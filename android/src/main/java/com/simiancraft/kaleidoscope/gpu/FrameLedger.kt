// Output-texture accounting for the GLES effect processors (issue #154).
//
// Each processor hands downstream one output texture per frame, wrapped in a
// TextureBufferImpl. WebRTC runs the frame's release callback synchronously on
// whichever thread drops the last reference: the capture thread, a renderer, or
// an encoder. A GL delete there only works if that thread's current EGL context
// shares the texture's, which is why OutputTargets posts every target home to
// the GL thread instead of deleting it in the callback.
//
// The ledger makes the lifecycle visible instead of assumed. It counts output
// textures created and deleted (both on the GL thread), and classifies each
// release by the EGL context current on the releasing thread:
//   - home:    the context the texture was created in (the capture thread's).
//   - foreign: some other context (a renderer or encoder thread).
//   - none:    EGL_NO_CONTEXT (a thread with no GL at all, such as an encoder's).
// Since the fix, where a release happens no longer matters for correctness; the
// classification stays as a record of who holds frames last. It also counts
// stranded intermediates released on upstream's behalf (ChainedFrames) and
// targets orphaned because their GL thread was gone (OutputTargets).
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
    private val deleted = AtomicLong()
    private val stranded = AtomicLong()
    private val orphaned = AtomicLong()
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

    /** An output texture was deleted on the GL thread. */
    fun onDeleted() {
        deleted.incrementAndGet()
    }

    /** A chain intermediate upstream never released was released on its behalf. */
    fun onStrandedRelease() {
        stranded.incrementAndGet()
    }

    /** A target came home after its GL thread was gone and could not be deleted. */
    fun onOrphaned() {
        orphaned.incrementAndGet()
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
        maybeSummary()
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
        val d = deleted.get()
        val home = releasedHome.get()
        val foreign = releasedForeign.get()
        val none = releasedNoContext.get()
        Log.i(
            TAG,
            "output textures created=$c deleted=$d live=${c - d} " +
                "frames released=${home + foreign + none} (home=$home foreign=$foreign none=$none) " +
                "stranded=${stranded.get()} orphaned=${orphaned.get()}",
        )
    }

    private fun describe(context: EGLContext): String =
        if (context == EGL14.EGL_NO_CONTEXT) "EGL_NO_CONTEXT" else "0x${context.nativeHandle.toString(16)}"
}
