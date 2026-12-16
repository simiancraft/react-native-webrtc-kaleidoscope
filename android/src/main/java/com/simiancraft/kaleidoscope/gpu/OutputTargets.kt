// Output render targets for one effect processor, recycled across frames on the
// GL thread (issue #154).
//
// A processor renders each frame into an output target (an Fbo: a color texture
// plus its framebuffer) and hands the texture downstream inside a VideoFrame.
// WebRTC runs the frame's release callback on whichever thread drops the last
// reference: the capture thread, a renderer, or, in a call, an encoder thread
// with no EGL context current. The old callback deleted the texture right there,
// so on an encoder thread the delete was a silent no-op and the texture leaked,
// one output frame per frame, until Android killed the app.
//
// The discipline here is the one WebRTC's own SurfaceTextureHelper uses for its
// frames: the release callback never touches GL. It posts the target home to the
// GL thread (the SurfaceTextureHelper handler, whose EGL context created it), and
// every GL call on a target happens there:
//   - A target that comes home goes onto a small free list and is reused for a
//     later frame, so a steady stream allocates nothing per frame.
//   - A target whose size no longer matches (a camera flip or a resolution
//     change), or that would overflow the free list, is deleted instead.
//   - After dispose(), the free list is gone and targets still downstream are
//     deleted as they come home; whenDrained() runs once the last one is back.
//     acquire() reopens the pool and cancels that pending action.
//
// Reuse is FIFO, and a target is only reused after every holder released it and
// the pipeline's one-frame delay has passed, so a later frame never renders into
// a texture someone is still reading.
//
// Everything except releaseCallback()'s Runnable runs on the GL thread.

package com.simiancraft.kaleidoscope.gpu

import android.opengl.EGLContext
import android.os.Handler
import android.util.Log

internal class OutputTargets(
    private val label: String,
) {
    private val free = ArrayDeque<Fbo>()
    private var width = 0
    private var height = 0
    private var open = true
    private var drained: (() -> Unit)? = null

    /** Targets handed downstream whose release has not yet come home. */
    var outstanding = 0
        private set

    /** A target sized [w] x [h]: a recycled one when available, else a new one. */
    fun acquire(
        w: Int,
        h: Int,
    ): Fbo {
        if (w != width || h != height) {
            deleteFree()
            width = w
            height = h
        }
        if (!open) {
            open = true
            drained = null
        }
        return free.removeFirstOrNull() ?: Fbo(w, h).also { FrameLedger.onCreated() }
    }

    /**
     * Take back a target that never left the processor (the frame failed before
     * handoff, or the pipeline drained it). GL thread.
     */
    fun recycle(target: Fbo) {
        if (!open || target.width != width || target.height != height || free.size >= MAX_FREE) {
            delete(target)
        } else {
            free.addLast(target)
        }
    }

    /**
     * The release callback for a frame carrying [target]. Runs on whichever
     * thread drops the frame's last reference; it only records the release and
     * posts the target home to [glThread], where recycle() runs in the context
     * that created it. [homeContext] is that context, for the ledger.
     */
    fun releaseCallback(
        target: Fbo,
        glThread: Handler,
        homeContext: EGLContext,
    ): Runnable {
        outstanding++
        return Runnable {
            FrameLedger.onRelease(label, homeContext)
            val posted =
                glThread.post {
                    outstanding--
                    recycle(target)
                    if (outstanding == 0) drained?.also { drained = null }?.invoke()
                }
            if (!posted) {
                // The GL thread is gone: the capturer stopped and disposed its
                // SurfaceTextureHelper, and the EGL context the target lived in
                // went with it. No thread left can delete it safely.
                FrameLedger.onOrphaned()
                Log.w(TAG, "$label: GL thread gone; output target ${target.texture} not recycled")
            }
        }
    }

    /**
     * Run [action] on the GL thread once no target is downstream: now if none is,
     * else when the last one comes home (unless acquire() reopens the pool first).
     */
    fun whenDrained(action: () -> Unit) {
        if (outstanding == 0) action() else drained = action
    }

    /** Delete the free targets and close the pool until the next acquire(). GL thread. */
    fun dispose() {
        deleteFree()
        open = false
    }

    private fun deleteFree() {
        while (true) delete(free.removeFirstOrNull() ?: return)
    }

    private fun delete(target: Fbo) {
        target.delete()
        FrameLedger.onDeleted()
    }

    companion object {
        private const val TAG = "Kaleidoscope.Frames"

        // Enough to cover a renderer and an encoder each holding a frame plus the
        // pipeline's pending one. More in flight than this allocates extra targets,
        // which are deleted as they come home rather than kept.
        private const val MAX_FREE = 3
    }
}
