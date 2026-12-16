// Output-texture accounting for the GLES effect processors (issue #154).
//
// Each processor hands downstream one output texture per frame, wrapped in a
// TextureBufferImpl whose release callback frees it. WebRTC runs that callback
// synchronously on whichever thread drops the last reference to the frame: the
// capture thread, a renderer, or an encoder. A GL delete only works on a thread
// whose current EGL context shares the texture's context, so WHERE the callback
// runs decides whether the texture is freed or leaked.
//
// The ledger makes that visible instead of assumed. It counts output textures
// created and freed across every processor, and classifies each release by the
// EGL context current on the releasing thread:
//   - home:    the context the texture was created in (the capture thread's).
//   - foreign: some other context (a renderer or encoder thread); shared or not,
//              the ledger cannot tell, so the delete may or may not have landed.
//   - none:    EGL_NO_CONTEXT; a GL delete here is a silent no-op, so the texture
//              is leaked.
// With EffectTuning.debugTiming on, it logs the first releases and every 300th
// (thread name + context), plus a summary every five seconds, under
// Kaleidoscope.Frames. The counters themselves are always maintained (a few
// atomic increments per frame); only the logging is gated.

package com.simiancraft.kaleidoscope.gpu

import android.opengl.EGL14
import android.opengl.EGLContext
import android.util.Log
import com.simiancraft.kaleidoscope.EffectTuning
import java.util.concurrent.atomic.AtomicLong

internal object FrameLedger {
    private const val TAG = "Kaleidoscope.Frames"
    private const val SUMMARY_INTERVAL_NS = 5_000_000_000L
    private const val SAMPLE_FIRST = 5L
    private const val SAMPLE_EVERY = 300L

    private val created = AtomicLong()
    private val releasedHome = AtomicLong()
    private val releasedForeign = AtomicLong()
    private val releasedNoContext = AtomicLong()
    private val lastSummaryNanos = AtomicLong()

    /** The EGL context current on the calling thread (EGL_NO_CONTEXT if none). */
    fun currentContext(): EGLContext = EGL14.eglGetCurrentContext()

    /** An output texture was allocated on the GL thread. */
    fun onCreated() {
        created.incrementAndGet()
        maybeSummary()
    }

    /**
     * An output frame's release callback ran. [home] is the context current when
     * the texture was created; the classification compares it with the context
     * current on THIS thread, which is the one the delete will run against.
     */
    fun onRelease(
        label: String,
        home: EGLContext,
    ) {
        val current = currentContext()
        val kind =
            when {
                current == EGL14.EGL_NO_CONTEXT -> {
                    releasedNoContext.incrementAndGet()
                    "none"
                }
                current == home -> {
                    releasedHome.incrementAndGet()
                    "home"
                }
                else -> {
                    releasedForeign.incrementAndGet()
                    "foreign"
                }
            }
        if (!EffectTuning.debugTiming) return
        val n = releasedHome.get() + releasedForeign.get() + releasedNoContext.get()
        if (n <= SAMPLE_FIRST || n % SAMPLE_EVERY == 0L) {
            Log.d(
                TAG,
                "$label release #$n thread='${Thread.currentThread().name}' context=$kind " +
                    "(current=${describe(current)} home=${describe(home)})",
            )
        }
    }

    private fun maybeSummary() {
        if (!EffectTuning.debugTiming) return
        val now = System.nanoTime()
        val last = lastSummaryNanos.get()
        if (now - last < SUMMARY_INTERVAL_NS || !lastSummaryNanos.compareAndSet(last, now)) return
        val c = created.get()
        val home = releasedHome.get()
        val foreign = releasedForeign.get()
        val none = releasedNoContext.get()
        Log.i(
            TAG,
            "output textures created=$c released=${home + foreign + none} " +
                "(home=$home foreign=$foreign none=$none) outstanding=${c - home - foreign - none}",
        )
    }

    private fun describe(context: EGLContext): String =
        if (context == EGL14.EGL_NO_CONTEXT) "EGL_NO_CONTEXT" else "0x${context.nativeHandle.toString(16)}"
}
