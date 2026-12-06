# Combined fix build 3dfd857 (EAS a68d35dc): iOS simulator

App footer: `v0.2.1 · 3dfd857 · 2026-12-06 22:26Z`. Installed clean (uninstalled first) on the iPhone 16 Pro simulator, iOS 18.3.1. Transforms were applied from identity. Each row has a `*-controls.png` crop showing the selected buttons. Square positions come from pixel classification and were checked by eye.

## A: built-in camera fixture, plain launch, no static-sim-cam

- Log: `[kld-sim-camera-fixture] starting the bundled video as the camera`. There is no `did not start` line and no `RTCFileVideoCapturer is not in this WebRTC build` line. 7 error-level lines; none mention Metal, MediaPipe, or the frame processor.
- No preset (`00-launch.png`): the preview is empty until a preset is selected, so the no-preset rows cannot be run on A.
- blur-high, no transform: red TL, green TR, blue BL, yellow BR, matching the file layout. F7 reads normally. The person is upright and the head mask is clean. **PASS**.
- blur-high transforms:

| Transform | red, green, blue, yellow | Result |
|---|---|---|
| X | TR, TL, BR, BL | left-right mirror, F7 backwards |
| Y | BL, BR, TL, TR | vertical flip |
| X+Y | BR, BL, TR, TL | half turn |
| 90 | TR, BR, TL, BL | clockwise, head right |
| 180 | BR, BL, TR, TL | half turn, equal to X+Y, not equal to 90 |
| 270 | BL, TL, BR, TR | counter-clockwise, head left |

- wolf-cave and simiancraft-dark, no transform: person upright, background upright, head mask clean.
- simiancraft-dark transforms (read from the backdrop text, the bright arc that sits bottom-left in the original, and the head): X is a mirror; Y is a vertical flip (arc top-left); X+Y and 180 are the same half turn (arc top-right); 90 is head right; 270 is head left. The person and the backdrop move as one.

## B: static-sim-cam 0.2.0 (grid still, 1920x1440 sensor orientation), after Reset

- No preset, no transform: red TL, green TR, blue BL, yellow BR, TOP reads normally. This is unchanged from c9b0b497 and 4287977 (portrait camera regression check, **PASS**).
- No-preset transforms: X is TR, TL, BR, BL (mirror). Y is BL, BR, TL, TR (vertical flip). X+Y is BR, BL, TR, TL (half turn; on 4287977 it was identity). 90 is TR, BR, TL, BL (clockwise). 180 is BR, BL, TR, TL (half turn, equal to X+Y). 270 is BL, TL, BR, TR (counter-clockwise).
- simiancraft-dark, no transform: unchanged from c9b0b497 and 4287977. X is a left-right mirror (text backwards, right side up). Y is a vertical flip. X+Y and 180 are the same half turn. 90 is head right. 270 is head left.
- Log: 10 error-level lines; none mention Metal, MediaPipe, or the frame processor.

## Pixel diffs (preview rect, mean absolute difference; changed fraction)

- simiancraft-dark 180 vs X+Y: A 0.00; 0.000. B 0.00; 0.000 (identical).
- simiancraft-dark 180 vs 90: A 22.74; 0.707. B 35.61; 0.776.
- B no transform vs 4287977 no transform: NONE 0.00; 0.000. simiancraft-dark 0.00; 0.000 (identical).

Every row matches the expected result on both camera paths.
