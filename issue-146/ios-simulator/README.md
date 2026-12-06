# Issue 146: iOS simulator evidence

Device: iPhone 16 Pro simulator, iOS 18.3.1 (22D8075), Xcode 16.2, macOS 14.6.1 host. The UI was driven through the accessibility tree with AXe 1.7.1. Screenshots come from `simctl io screenshot`. Most are stored at half size (603x1311); the thumbnail comparisons and transform-control crops are full size.

## How the camera was fed

The simulator has no camera sensor. Two separate mechanisms were used, and each folder says which one.

- **static-sim-cam 0.2.0** (github.com/adcaudill/static-sim-cam, MIT). Tarball SHA-256 `e97ff4af828a5f2968942f07eda81ef9e006d7c7d17304c1af641afcdd9262aa`, notarized Developer ID "Adam Caudill (2QZH4ZXY32)". `static-sim-cam launch com.simiancraft.kaleidoscope.demo --grant-camera --device <udid>` injects `libStaticSimCam.dylib` into that one launch through `SIMCTL_CHILD_DYLD_INSERT_LIBRARIES`. The dylib replaces AVCaptureDevice, AVCaptureSession, and AVCaptureVideoDataOutput with frames from a still image at 30 fps. The app binary is not modified. The tool was never armed, so a plain launch is not injected. Log lines from the injected runs: `[static-sim-cam:inject] capture hooks installed`, `frame delivery started (30 fps)`, `session ... started (camera: Static Sim Cam (Front))`.
  - The still image is a person standing on a grey grid with "TOP" at top centre and coloured corner squares. Upright, the corners are red top-left, green top-right, blue bottom-left, and yellow bottom-right. The file fed to the tool is that portrait rotated 90 degrees counter-clockwise into a 1920x1440 sensor-orientation image: green top-left, yellow top-right, red bottom-left, blue bottom-right. With no preset and no transform the preview shows the upright layout, with TOP reading normally.
- **Built-in camera fixture** (build c39ef037). The app plays the bundled `kld_sim_camera.mp4` (720x1280, identity preferredTransform, 4.0 s) as the camera. static-sim-cam was not used: its status was `armed: false`, and the running process mapped no StaticSimCam image.

## Builds

| Folder | EAS build | App footer | Camera |
|---|---|---|---|
| smoke, phase3 | c9b0b497 | v0.2.0 · ab6f669 · 2026-12-05 01:24Z | static-sim-cam |
| fixture-build | c39ef037 | v0.2.1 · 2975daf · 2026-12-06 18:55Z | built-in fixture |
| transform-table, thumbnail-crop/after-4287977 | 29252d97 (thumbnail fix) | v0.2.1 · 4287977 · 2026-12-06 22:05Z | static-sim-cam |

## Results

### Phase 2 smoke (smoke/, c9b0b497): PASS, with one defect found in Phase 3 review

- Presets: 64 of 64 applied, and the app was alive after every one. On the first pass one tile (data-mesh-datafield) was not checked because the category tap missed; it applied on the retry.
- Book vs picker: the picker lists 64 ids and `demo/kaleidoscope.preset-book.ts` (main at 2008883) has 64. None are missing, none are extra, and there are no duplicates.
- Sliders: 888 of 888 driven to both ends; app alive throughout. On the first pass 778 of 855 reached both ends (data-mesh-datafield's 33 sliders were added on retry). Every miss was the screenshot-based thumb locator (scroll momentum, or a thumb stopping short of the end), not the app. Every slider was re-driven until it reached both ends. Record: `smoke-results.jsonl` (phases `slider`, `redrive-slider`, and `redrive2-slider`).
- Mask: hardness and threshold both reached both ends.
- Transforms: the app was alive after each of flip-x, flip-y, rotate-90, rotate-180, rotate-270, and rotate-0. Their visual results are in phase3/ and transform-table/.
- Shader controls: every shader preset exposes its sliders (1 for blur up to 34 for corporate-blobs). The 12 backgrounds have none.
- Thumbnails: **FAIL on content**. Every tile shows an image, but tiles sourced from bundled assets show only the top-left corner of their 320x180 image; see thumbnail-crop/.
- Log, at debug level from 12:53 to 16:05 CST (the sweep, the retries, and Phase 3 across two launches): 27 error-level lines. They are 7 UIKit system-gesture-gate timeouts, 14 network connection lines, 4 expo-updates download failures, and 2 UIKit focus notes. No error- or fault-level line mentions Metal, MediaPipe, or the frame processor. `log-error-level.txt` has them verbatim.

### Phase 3 vision (phase3/, c9b0b497, static-sim-cam)

The demo keeps slider and mask state across relaunches. Two earlier Phase 3 runs inherited the sweep's slider minima, including mask 0.01/0.01, and were discarded. This run starts after Reset (mask 0.60/0.75).

| Preset | Person kept | Background replaced | Notes |
|---|---|---|---|
| simiancraft-dark (catalog image) | yes | yes | |
| wolf-cave (user image) | yes | yes | |
| wizard-tower (image world) | yes | yes | |
| blur-high | yes (sharp) | camera background blurred | |
| plasma-fast | yes | yes | animates: 38% of preview pixels change in 1.5 s; `video/plasma-fast.mp4` |
| clouds | yes | yes | animates: 30% change |
| simiancraft-dark, static control | | | 0% change over the same 1.5 s |
| fairy-grotto | yes | yes | cave mouth: pale grey-white with faint cloud texture; neither the person nor the camera shows through |
| fairy-hollow | yes | yes | cave mouth: flat white |

Transforms on simiancraft-dark, from identity (`transform-recheck/` has the controls screenshots):
- X (↔): vertical flip, not left-right.
- Y (↕): left-right mirror.
- 90: quarter turn, head left.
- 180: the same as 90, not upside down.
- 270: quarter turn, head right.
- 0: upright.

### Fixture build (fixture-build/, c39ef037, no static-sim-cam)

- Log, verbatim: `[kld-sim-camera-fixture] starting the bundled video as the camera`. There is no `did not start` line and no `RTCFileVideoCapturer is not in this WebRTC build` line. There are 7 error-level lines (libCoreFSCache, expo-updates, UIKit focus); none mention Metal, MediaPipe, or the frame processor.
- No frames appear in the preview before a preset is selected (60 s). Frames appear once a preset is applied.
- The person is **upside down** in every composite, while background images are upright. The head is degraded in every composite: blocky, hair missing, backdrop visible through the forehead.
- Person kept and background replaced: simiancraft-dark, wolf-cave, wizard-tower, and blur-high pass, all with the person inverted. plasma-fast animates (27% change), and so does clouds (30%).
- Transforms: X gives the person upright with the backdrop upside down and backwards. Y gives a left-right mirror with the person still inverted. 90 and 180 are identical (head right). 270 gives head left.

### Transform table (transform-table/, 4287977, static-sim-cam)

Square positions are found by pixel classification and checked by eye. Each row's controls screenshot shows the selected buttons.

| Transform | No preset: red, green, blue, yellow | simiancraft-dark (backdrop text, arc, head) |
|---|---|---|
| none | TL, TR, BL, BR | upright |
| X | TR, TL, BR, BL (left-right mirror) | vertical flip |
| Y | BL, BR, TL, TR (vertical flip) | left-right mirror |
| X+Y | TL, TR, BL, BR (identity) | half turn |
| 90 | TR, BR, TL, BL (90 clockwise) | 90 counter-clockwise |
| 180 | TR, BR, TL, BL (same as 90) | same as 90 |
| 270 | BL, TL, BR, TR (90 counter-clockwise) | 90 clockwise |

One rule fits all 14 rows. A transform stage whose input is the camera frame applies the requested operation. Each stage whose input is a previous stage's output adds a half turn. 180 always equals 90.

### Thumbnail crop (thumbnail-crop/)

- before-c9b0b497/: every category's tiles on c9b0b497. Classic (outrun), Home Light, and Boardroom (data-mesh) show only the top-left corner of their files; compare `repo-files-*.png` with `ios-tiles-*.png`. The string-sourced world tiles (fairy-cave Grotto and Hollow) show the whole image.
- after-4287977/: every category on 4287977, including the four key categories (outrun, home, data-mesh, and fairy-cave) at full size. Every bundled tile shows its whole image: Classic has the sun and grid, Home Light the sofa, and Boardroom the wave lines. Grotto and Hollow are unchanged.
- sheets/: `repo-thumbnails-all-53.png` holds the 53 bundled files in `demo/assets/thumbnails/` (alphabetical). `before-*` and `after-*` hold all 25 categories. On 4287977 all 53 bundled tiles match their files by content. The other 11 tiles are string-sourced and show their whole image on both builds.

## What the simulator does not cover

Real camera sensor frames, on-device Metal and Neural Engine performance, and frame rate and thermals.
