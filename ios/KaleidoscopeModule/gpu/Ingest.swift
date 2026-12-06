// Ingest: the ONE place camera orientation is normalized on iOS.
//
// ===== Why this exists (read before "fixing" any effect's orientation) =====
//
// The camera hands us an RTCVideoFrame whose CVPixelBuffer is raw sensor-space
// (typically a LANDSCAPE NV12 buffer) plus a separate `frame.rotation` (0/90/
// 180/270) that the display would otherwise apply downstream. The old iOS code
// ingested the buffer with NO rotation, so the "original" BGRA texture was raw
// landscape; every effect then re-corrected orientation itself (transform ops
// conjugated screen<->buffer, the background pre-oriented through an extra
// transform pass, FrameBridge preserving frame.rotation so the consumer rotated
// the whole composite). That per-effect cascade is what this module removes.
//
// `ingest(...)` below folds `frame.rotation` INTO the CoreImage NV12->BGRA
// render, so the single ingest produces a DISPLAY-UPRIGHT "original" BGRA
// texture. The original buffer is sized with display dims (buffer dims swapped
// on a 90/270 frame), so the upright image fills it without clamping. Effects
// then emit `rotation 0` (the pixels are already upright; nothing downstream
// should re-rotate them). This mirrors android/.../gpu/Ingest.kt, which folds
// the display rotation into the OES->2D pass so its FBO is display-upright.
//
// After ingest the "original" texture is canonical: every downstream pass
// (transform mat2, background cover-fit + composite, blur, the segmentation mask
// downscale) reads an already-upright frame and applies NO further orientation
// correction.
//
// ===== Two SEPARATE concerns; do not conflate them =====
//
//   (1) DISPLAY ROTATION (this file). The camera-vs-display rotation. Lives
//       here, once. `ROTATION_DIRECTION` is the single sign knob.
//
//   (2) METAL PER-PASS V-FLIP (NOT this file). Every Metal render-to-texture
//       pass in this module flips vertically in buffer space, because the
//       transpiled spirv-cross passthrough vertex does not negate
//       gl_Position.y (see MetalRenderer header). That is a RENDER-PASS-COUNT
//       parity property, independent of the camera. The composite samples the
//       original directly in its single pass, so a single-pass effect's
//       foreground lands correct with no V term of its own (the ingest's
//       pre-flip, below, accounts for that one pass); blur's background travels
//       through extra ping-pong passes (odd parity) and so still needs its own
//       V term in the blur layer pass.
//
// The ingest is a CoreImage render, not a Metal pass, but it is NOT outside (2):
// the first Metal pass that samples the "original" flips it vertically like any
// other pass, so a single-pass effect emits the ingest's output upside down
// unless the ingest allows for it. The ingest therefore pre-flips V
// (INGEST_V_FLIP). That is the one V term the ingest owns; it must not grow
// another to patch a later pass.
//
// ===== Calibration: it must hold at EVERY rotation, not only portrait =====
//
// The two knobs are ROTATION_DIRECTION (-1) and INGEST_V_FLIP (true). A phone in
// portrait only ever delivers rotation 90 or 270, and at those two rotations
// this pair is the SAME affine as the pair it replaced (ROTATION_DIRECTION +1
// with a screen-horizontal mirror): the two differ by exactly a half turn, and
// a rotation sign error is also a half turn at 90/270, so they cancel. At
// rotation 0 and 180 nothing cancels, and the old pair rendered the frame
// rotated 180 degrees. Rotation 0 is not exotic:
//   - every processor after the first in a chain ingests the previous stage's
//     output, which is a rotation-0 BGRA frame (a transform op after a
//     composite read its input rotated 180 degrees, so flip-x showed as a
//     vertical flip and rotate-cw as counter-clockwise);
//   - a file or screen source delivers rotation 0;
//   - a device held in landscape delivers rotation 0 or 180.
// The old mirror was explained as undoing a selfie-mirrored front-camera
// buffer. It was compensating the rotation sign, not the camera: this pair has
// no mirror and produces the identical portrait frame, and a rotation-0 source
// with no mirror in it came out rotated 180 degrees under the old pair.
//
// So when judging a change here, check a rotation-0 source AND a portrait
// camera. Portrait alone cannot tell this pair from the wrong one.

import CoreGraphics
import CoreVideo
import Foundation

enum Ingest {
    /// The rotation sign: the display rotation is applied as
    /// ROTATION_DIRECTION * frame.rotation about the image center, in CoreImage's
    /// CCW-positive convention. -1 is the direction that is right at all four
    /// rotations; see "Calibration" in the header before changing it. (Android's
    /// analogue is Ingest.ROTATION_DIRECTION.)
    static let ROTATION_DIRECTION: CGFloat = -1.0

    /// Screen-horizontal mirror, applied in DISPLAY space after the rotate and
    /// origin-snap (see uprightTransform step 3). False: the ingest does not
    /// mirror. It must NOT be folded into the rotate via scaledBy if it is ever
    /// needed: a source-space horizontal flip composed with a 90/270 rotation is a
    /// diagonal reflection that swaps the U/V axes and transposes flip-x with
    /// flip-y downstream.
    static let INGEST_MIRROR_X = false

    /// Vertical flip, applied in DISPLAY space with the mirror. True: it cancels
    /// the vertical flip of the first Metal pass that samples the "original" (see
    /// concern (2) in the header), so a single-pass effect emits an upright frame
    /// at every rotation.
    static let INGEST_V_FLIP = true

    /// Normalize a frame rotation to {0, 90, 180, 270}.
    static func normalize(_ degrees: Int) -> Int {
        ((degrees % 360) + 360) % 360
    }

    /// Does this frame rotation swap buffer dims into display dims?
    static func swaps(_ frameRotation: Int) -> Bool {
        let r = normalize(frameRotation)
        return r == 90 || r == 270
    }

    /// Display width for a buffer of `bufferWidth` x `bufferHeight` at `rotation`.
    static func displayWidth(bufferWidth: Int, bufferHeight: Int, rotation: Int) -> Int {
        swaps(rotation) ? bufferHeight : bufferWidth
    }

    /// Display height for a buffer of `bufferWidth` x `bufferHeight` at `rotation`.
    static func displayHeight(bufferWidth: Int, bufferHeight: Int, rotation: Int) -> Int {
        swaps(rotation) ? bufferWidth : bufferHeight
    }

    /// The CoreImage affine that maps the raw `sourceExtent` (buffer-space) image
    /// into a DISPLAY-UPRIGHT image whose origin is (0,0) and whose size is the
    /// display dims. The pipeline, in the order the pixels experience it:
    ///   1. rotate about the SOURCE center by ROTATION_DIRECTION * frameRotation,
    ///   2. snap the rotated bbox to the origin (now the upright DISPLAY rect),
    ///   3. THEN, in that display frame, fold in the V pre-flip / mirror.
    ///
    /// The mirror/V MUST be applied in display space (step 3), not folded into the
    /// rotate via `scaledBy` (step 1). `CGAffineTransform`'s builder methods PREPEND
    /// in point order, so an inline `t.scaledBy(...)` between the rotate and the
    /// inverse-center translate applies the scale to the point BEFORE the rotation,
    /// i.e. in SOURCE space. A horizontal flip in source space, composed with a
    /// 90/270 rotation, is a reflection across a DIAGONAL: it SWAPS the U and V axes
    /// of the produced texture. Downstream the transform shader negates U for flip-x
    /// and V for flip-y about an axis-aligned UV frame, so a U<->V-swapped original
    /// makes flip-x read as a vertical flip and flip-y as a horizontal mirror (the
    /// two ops transpose), and the debug grid lands rotated 90. Mirroring AFTER the
    /// rotation, about the DISPLAY center, is a clean screen-horizontal flip (negate
    /// U only) that leaves the axes aligned. (This is what the prior comment CLAIMED
    /// the code did; the composition order silently defeated it.)
    ///
    /// CoreImage is a bottom-left, CCW-positive coordinate system; this returns a
    /// transform to feed `CIImage.transformed(by:)` before `render(_:to:bounds:)`.
    static func uprightTransform(sourceExtent: CGRect, frameRotation: Int) -> CGAffineTransform {
        let r = normalize(frameRotation)
        let radians = ROTATION_DIRECTION * CGFloat(r) * .pi / 180.0

        // Step 1: rotate about the source center.
        let cx = sourceExtent.midX
        let cy = sourceExtent.midY
        var t = CGAffineTransform(translationX: cx, y: cy)
        t = t.rotated(by: radians)
        t = t.translatedBy(x: -cx, y: -cy)

        // Step 2: snap the rotated bbox to the origin so the content sits in the
        // positive quadrant; its size is now the upright DISPLAY rect.
        let rotatedBounds = sourceExtent.applying(t)
        t = t.concatenating(
            CGAffineTransform(translationX: -rotatedBounds.origin.x, y: -rotatedBounds.origin.y)
        )

        // Step 3: the V pre-flip (and the mirror, if enabled), IN DISPLAY SPACE. The
        // upright content now spans (0,0)..(displayW, displayH); reflect about the
        // display center so each is a true screen-axis flip regardless of
        // frame.rotation. Concatenated AFTER `t` (point order: rotate+snap first,
        // then this reflection), so it acts on the already-upright display frame.
        if INGEST_MIRROR_X || INGEST_V_FLIP {
            let displayW = rotatedBounds.width
            let displayH = rotatedBounds.height
            let dcx = displayW / 2
            let dcy = displayH / 2
            var mirror = CGAffineTransform(translationX: dcx, y: dcy)
            mirror = mirror.scaledBy(x: INGEST_MIRROR_X ? -1 : 1, y: INGEST_V_FLIP ? -1 : 1)
            mirror = mirror.translatedBy(x: -dcx, y: -dcy)
            t = t.concatenating(mirror)
        }

        return t
    }
}
