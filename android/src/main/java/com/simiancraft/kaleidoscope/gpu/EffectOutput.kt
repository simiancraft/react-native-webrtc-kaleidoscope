// The output side shared by the GLES effect processors: where a frame is
// rendered to, how it is handed downstream, and how it comes back.
//
// Per frame, on the GL thread:
//   1. target(w, h) gives the processor a render target from its pool.
//   2. The processor renders into it, then calls handoff(), which fences the
//      target through the one-frame FramePipeline and returns the PREVIOUS
//      frame, wrapped in a VideoFrame whose release callback posts its target
//      home to the GL thread (see OutputTargets). The first frame returns null,
//      and the caller forwards the original frame for that one frame.
//   3. If rendering fails before handoff, discard() returns the target unused.
//
// release() frees everything the processor holds on the output side (the
// pending frame, the free targets, the YUV converter). Targets still downstream
// are deleted as they come home, and the converter, which those frames may still
// convert through, goes once the last of them is back.

package com.simiancraft.kaleidoscope.gpu

import android.graphics.Matrix
import com.simiancraft.kaleidoscope.EffectTuning
import com.simiancraft.kaleidoscope.webrtc.SurfaceTextureHelper
import com.simiancraft.kaleidoscope.webrtc.TextureBufferImpl
import com.simiancraft.kaleidoscope.webrtc.TextureBufferType
import com.simiancraft.kaleidoscope.webrtc.VideoFrame
import com.simiancraft.kaleidoscope.webrtc.YuvConverter

internal class EffectOutput(
    private val label: String,
) {
    private val targets = OutputTargets(label)
    private val pipeline = FramePipeline()
    private var yuvConverter: YuvConverter? = null

    /** A render target sized [width] x [height] for this frame. */
    fun target(
        width: Int,
        height: Int,
    ): Fbo = targets.acquire(width, height)

    /** Return a target that was never handed off (the frame failed). */
    fun discard(target: Fbo) = targets.recycle(target)

    /**
     * Hand [target] (rendered, unbound) downstream through the one-frame
     * pipeline. Returns the previous frame ready to send, or null on the first.
     */
    fun handoff(
        target: Fbo,
        timestampNs: Long,
        textureHelper: SurfaceTextureHelper,
    ): VideoFrame? {
        // Pixels are display-upright after the ingest, so every effect emits rotation 0.
        val ready = pipeline.enqueue(target, 0, timestampNs, EffectTuning.debugTiming, label) ?: return null
        val converter = yuvConverter ?: YuvConverter().also { yuvConverter = it }
        val glThread = textureHelper.handler
        val marker = ChainedFrames.Marker()
        val sendHome = targets.releaseCallback(ready.target, glThread, FrameLedger.currentContext())
        val buffer =
            TextureBufferImpl(
                ready.target.width,
                ready.target.height,
                TextureBufferType.RGB,
                ready.target.texture,
                Matrix(),
                glThread,
                converter,
                Runnable {
                    marker.released = true
                    sendHome.run()
                },
            )
        ChainedFrames.register(buffer, marker)
        return VideoFrame(buffer, ready.rotation, ready.timestampNs)
    }

    /**
     * Free the output side: the pending frame, the free targets, and (once no
     * frame that might still convert through it is downstream) the YUV converter.
     * GL thread.
     */
    fun release() {
        pipeline.drain()?.let(targets::recycle)
        targets.dispose()
        targets.whenDrained {
            yuvConverter?.release()
            yuvConverter = null
        }
    }
}
