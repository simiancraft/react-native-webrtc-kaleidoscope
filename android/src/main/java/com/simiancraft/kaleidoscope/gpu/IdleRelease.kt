// Frees a processor's GPU resources once its frames stop (issue #154).
//
// react-native-webrtc builds a fresh processor on every _setVideoEffects call
// and drops the old one, so a replaced processor kept its camera and scratch
// targets, its programs and images, and its mask until the EGL context died.
// 155.0.2 adds a teardown hook, VideoFrameProcessor.release(), but as a default
// method these processors cannot override it while they also build against
// peers that lack it (every LiveKit release so far, and react-native-webrtc
// before 155.0.2). Each processor instead schedules a check on its GL thread; once
// no frame has arrived for IDLE_NS, it frees what it holds. A processor that is
// still in use simply rebuilds lazily on its next frame (its resources are all
// created on demand), at the cost of a mask warm-up after a long pause.
//
// touch() and the check both run on the GL thread, so no locking is needed. A
// processor whose GL thread is gone (the capturer stopped) never gets the check;
// its context went with that thread.

package com.simiancraft.kaleidoscope.gpu

import android.os.Handler

internal class IdleRelease(
    private val onIdle: () -> Unit,
) {
    private var lastFrameNanos = 0L
    private var glThread: Handler? = null
    private var scheduled = false

    private val check =
        object : Runnable {
            override fun run() {
                val idle = System.nanoTime() - lastFrameNanos
                if (idle >= IDLE_NS) {
                    scheduled = false
                    onIdle()
                } else {
                    glThread?.postDelayed(this, (IDLE_NS - idle) / 1_000_000L + 1)
                }
            }
        }

    /** A frame arrived on [handler]'s thread. GL thread. */
    fun touch(handler: Handler) {
        lastFrameNanos = System.nanoTime()
        if (scheduled && glThread === handler) return
        glThread?.removeCallbacks(check)
        glThread = handler
        scheduled = true
        handler.postDelayed(check, IDLE_NS / 1_000_000L)
    }

    companion object {
        // Long enough that a stalled camera does not lose its mask, short enough
        // that switching effects back and forth does not pile up processors.
        private const val IDLE_NS = 5_000_000_000L
    }
}
