import fs from 'node:fs';
import path from 'node:path';
import { LOG_TAG } from '../lib/constants';
import { registerDangerousPatch } from '../lib/mods';
import type { ExpoConfig } from '../lib/types';
import { copyIosAssets } from './assets';
import { bumpDeploymentTarget } from './deployment-target';
import { patchPodfileLinkerFlags } from './linker-flags';
import { patchPodfile, resolveWebrtcPod } from './pods';

/**
 * iOS prebuild patches, registered as a chained dangerous mod (see
 * registerDangerousPatch). All idempotent and non-fatal:
 *   1. declare react-native-webrtc with `:modular_headers => true` in the Podfile,
 *   2. merge the conditional OTHER_LDFLAGS that MediaPipe and other pods set
 *      (see linker-flags.ts), in the Podfile's post_install hook,
 *   3. raise ios.deploymentTarget so autolinking doesn't drop the pod,
 *   4. copy every referenced image + composite thumbnail into the app target.
 */
export function withKaleidoscopeIos(config: ExpoConfig): ExpoConfig {
  return registerDangerousPatch(config, 'ios', ({ projectRoot, platformProjectRoot }) => {
    if (platformProjectRoot)
      patchPodfileOnDisk(path.join(platformProjectRoot, 'Podfile'), projectRoot);

    if (platformProjectRoot) bumpDeploymentTarget(platformProjectRoot);

    if (projectRoot && platformProjectRoot) {
      try {
        copyIosAssets(projectRoot, platformProjectRoot);
      } catch (error) {
        console.warn(
          `${LOG_TAG} Could not bundle resources into the iOS app target; bundled images/thumbnails may be missing at runtime. ${String(error)}`,
        );
      }
    }
  });
}

/**
 * Apply both Podfile patches in one read and one write. Each patch is guarded on
 * its own: a failure falls back to a logged manual instruction rather than
 * throwing out of prebuild, and never blocks the other patch.
 */
function patchPodfileOnDisk(podfilePath: string, projectRoot: string | undefined): void {
  const pod = resolveWebrtcPod(projectRoot);
  let original: string;
  try {
    original = fs.readFileSync(podfilePath, 'utf8');
  } catch (error) {
    const manualLine = pod
      ? ` Add "pod '${pod.podName}', :path => '../node_modules/${pod.packageDir}', :modular_headers => true" inside your app target manually.`
      : '';
    console.warn(
      `${LOG_TAG} Could not read the Podfile, so it was not patched.${manualLine} ${String(error)}`,
    );
    return;
  }

  let patched = original;
  if (pod) patched = patchPodfile(patched, pod);

  const withLinkerFlags = patchPodfileLinkerFlags(patched);
  if (withLinkerFlags === null) {
    console.warn(
      `${LOG_TAG} The Podfile has no post_install hook to extend, so the conditional OTHER_LDFLAGS merge was not added. If the iOS link fails on undefined "mediapipe::" symbols, see "iOS linker flags" in the README.`,
    );
  } else {
    patched = withLinkerFlags;
  }

  if (patched === original) return;
  try {
    fs.writeFileSync(podfilePath, patched);
  } catch (error) {
    console.warn(`${LOG_TAG} Could not write the patched Podfile. ${String(error)}`);
  }
}
