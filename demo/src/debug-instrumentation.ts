// Opt-in native debug instrumentation for test builds. Built with
// EXPO_PUBLIC_KALEIDOSCOPE_DEBUG=1, the demo turns on the library's native debug
// flag at startup: per-frame GPU timing under the "Perf" logcat tag, and the
// output-frame ledger (textures created and released, and on which thread and
// EGL context) under "Kaleidoscope.Frames". Any other build leaves it off. No
// native module on web, so this is a no-op there.

import { requireOptionalNativeModule } from 'expo';

type DebugModule = { setDebugTiming?: (enabled: boolean) => void };

export const enableDebugInstrumentation = (): void => {
  if (process.env.EXPO_PUBLIC_KALEIDOSCOPE_DEBUG !== '1') return;
  requireOptionalNativeModule<DebugModule>('RnWebrtcKaleidoscope')?.setDebugTiming?.(true);
};
