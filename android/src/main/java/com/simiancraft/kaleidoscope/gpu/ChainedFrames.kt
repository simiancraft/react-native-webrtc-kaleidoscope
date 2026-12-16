// Output frames that a later processor in the same chain consumes (issue #154).
//
// react-native-webrtc before 155 and @livekit/react-native-webrtc before 150.2
// never release the frames passed between processors in a chain:
// VideoEffectProcessor.onFrameCaptured hands processor N's output to processor
// N+1 as input and drops it without a release. Stacked effects (a transform over
// a preset, or a 180 degree rotation, which runs as two flips) then strand one
// output frame per frame, and its texture with it. Later versions release each
// intermediate right after the next processor returns.
//
// Every output frame a kaleidoscope processor creates is registered here with a
// marker its release callback sets. When a kaleidoscope processor receives one
// of those frames as its INPUT, it posts a check to the GL thread. The check runs
// after onFrameCaptured has returned: a fixed upstream has already released the
// frame (the marker is set), so the check does nothing; an older one has not,
// and nothing else holds an intermediate, so the check releases it, standing in
// for the release upstream skipped. Either way the frame is released once.

package com.simiancraft.kaleidoscope.gpu

import android.os.Handler
import com.simiancraft.kaleidoscope.webrtc.TextureBuffer
import java.util.WeakHashMap

internal object ChainedFrames {
    /** Set by an output frame's release callback when its last reference drops. */
    class Marker {
        @Volatile
        var released = false
    }

    // Keyed by identity (TextureBufferImpl does not override equals). Weak, so a
    // released frame's entry goes with the frame.
    private val markers = WeakHashMap<TextureBuffer, Marker>()

    fun register(
        buffer: TextureBuffer,
        marker: Marker,
    ) {
        synchronized(markers) { markers[buffer] = marker }
    }

    /**
     * [input] arrived at a processor. If it is a kaleidoscope output frame, check
     * on [glThread], once the chain has finished with it, that upstream released
     * it; release it there if not.
     */
    fun settleAfterChain(
        input: TextureBuffer,
        glThread: Handler,
    ) {
        val marker = synchronized(markers) { markers[input] } ?: return
        glThread.post {
            if (!marker.released) {
                FrameLedger.onStrandedRelease()
                input.release()
            }
        }
    }
}
