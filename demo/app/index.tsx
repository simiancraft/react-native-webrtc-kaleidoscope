// Single demo screen, dogfooding the packaged consumable components:
//   - PresetBookMenu (./ui)  the selector: pick a composite -> kaleidoscope.
//   - PresetControlPanel (./controls)  the editor: live-tune the active preset's
//     layer uniforms, emitting patches the host routes into kaleidoscope.
//   - MaskControlPanel / TransformControlPanel  the mask + geometry verbs.
//
// Selection state (preset id, control patches, mask) lives in the persisted
// KaleidoscopeStateProvider (see _layout.tsx) and survives reloads; the screen
// owns only the transform toggles, and re-issues the full command on every
// change (transform and mask are absolute). bindKaleidoscope owns the composite
// and surfaces the live track via onTrack. Presets come from ../kaleidoscope.preset-book.

import Constants from 'expo-constants';
import type { ReactNode } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  bindKaleidoscope,
  type KaleidoscopeBinding,
  type PatchesFor,
} from 'react-native-webrtc-kaleidoscope';
import { useKaleidoscopeState } from 'react-native-webrtc-kaleidoscope/persistence';
import {
  PresetBookMenu,
  PresetTile,
  type RenderTile,
} from 'react-native-webrtc-kaleidoscope/preset-book-menu';
import {
  KaleidoscopeThemeProvider,
  MaskControlPanel,
  PresetControlPanel,
  TransformControlPanel,
} from 'react-native-webrtc-kaleidoscope/preset-control-panel';
import { type PresetId, presets } from '../kaleidoscope.preset-book';
import { enableDebugInstrumentation } from '../src/debug-instrumentation';
import { readDeepLink, writeDeepLink } from '../src/deep-link';
import { presetToParams, resolvePreset } from '../src/deep-link-resolve';
import { Footer } from '../src/footer';
import { useLoopbackCall } from '../src/use-loopback-call';
import type { LoopbackCall } from '../src/use-loopback-call.types';
import { useLoopbackStream } from '../src/use-loopback-stream';
import { VideoPreview } from '../src/video-preview';

// Demo-owned (consumer-supplied) ids, for the badge only; the mechanism is
// identical to the library presets. The badge rides on the picker's renderTile slot.
const DEMO_OWNED: ReadonlySet<string> = new Set([
  'wolf-cave',
  'underwater',
  'wizard-tower',
  'fairy-cave',
  'nebula',
  'simianlights',
  'clouds',
  'observation-deck',
  'corporate-blobs',
]);

const renderDemoTile: RenderTile = (preset, state) => (
  <PresetTile
    label={preset.label}
    uri={state.uri}
    selected={state.selected}
    disabled={state.disabled}
    onPress={state.onPress}
    testID={state.testID}
    badge={DEMO_OWNED.has(preset.id) ? 'demo-owned' : undefined}
  />
);

const VERSION = Constants.expoConfig?.version ?? '?';
const BUILD = (Constants.expoConfig?.extra?.build ?? {}) as { gitSha?: string; builtAt?: string };
const GIT_SHA = (BUILD.gitSha ?? 'local').slice(0, 7);
const BUILT_AT = BUILD.builtAt ? `${BUILD.builtAt.replace('T', ' ').slice(0, 16)}Z` : 'dev';
const BUILD_LINE = `v${VERSION} · ${GIT_SHA} · ${BUILT_AT}`;

const callStatusLine = (call: LoopbackCall): string => {
  switch (call.status) {
    case 'off':
      return 'call: off';
    case 'connecting':
      return 'call: connecting…';
    case 'connected':
      return 'call: connected; the frames below were encoded, sent, and decoded in-process';
    case 'error':
      return `call error: ${call.error.message}`;
  }
};

const Section = ({
  title,
  flex,
  children,
}: {
  title: string;
  flex?: number;
  children: ReactNode;
}) => (
  <View style={[styles.section, flex != null ? { flex } : null]}>
    <Text style={styles.sectionTitle}>{title}</Text>
    {children}
  </View>
);

export default function DemoScreen() {
  // Android is edge-to-edge from SDK 54: pad past the translucent navigation bar.
  const insets = useSafeAreaInsets();
  const stream = useLoopbackStream();
  // The persisted selection: preset id, per-preset control patches, and mask.
  const {
    hydrated,
    presetId: art,
    mask,
    patches,
    setPreset,
    setMask,
    setPatch,
    patchesFor,
    reset,
  } = useKaleidoscopeState<typeof presets>();
  const [flipX, setFlipX] = useState(false);
  const [flipY, setFlipY] = useState(false);
  const [rotate, setRotate] = useState(0);
  const [displayTrack, setDisplayTrack] = useState<MediaStreamTrack | null>(null);
  const [callOn, setCallOn] = useState(false);
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [controls, setControls] = useState<KaleidoscopeBinding<typeof presets> | null>(null);
  // Deep link: resolve the URL params to a preset id once at mount (null = no
  // params; on native there is no URL, so always null). Applied after hydration.
  const [deepLinkId] = useState(() => resolvePreset(presets, readDeepLink()));
  const deepLinkApplied = useRef(false);

  useEffect(() => {
    enableDebugInstrumentation();
  }, []);

  const sourceTrack = useMemo<MediaStreamTrack | null>(() => {
    if (stream.status !== 'ready') return null;
    return (stream.stream.getVideoTracks()[0] ?? null) as unknown as MediaStreamTrack | null;
  }, [stream]);

  // Bind once per source track.
  useEffect(() => {
    if (!sourceTrack) {
      setControls(null);
      return;
    }
    const c = bindKaleidoscope(sourceTrack, { presets, onTrack: setDisplayTrack });
    setControls(c);
    return () => {
      c.dispose();
      setDisplayTrack(null);
    };
  }, [sourceTrack]);

  // Re-issue each verb on change (transform and mask are absolute). The art
  // axis waits for hydration so the restored preset (with its stored patches)
  // is the first thing applied, not flashed over by the default. Split the
  // null case so each call matches a kaleidoscope() overload.
  // biome-ignore lint/correctness/useExhaustiveDependencies: patchesFor is read at apply time; live patches go through onPatch, not a re-apply.
  useEffect(() => {
    if (!controls || !hydrated) return;
    if (art) controls.kaleidoscope(art, patchesFor(art));
    else controls.kaleidoscope(null);
  }, [controls, art, hydrated]);
  // Apply a deep link once, after hydration, so a pasted URL wins over the
  // persisted selection; then canonicalize the URL to ?preset=<id> for sharing.
  useEffect(() => {
    if (!hydrated || deepLinkApplied.current) return;
    deepLinkApplied.current = true;
    if (!deepLinkId) return;
    if (deepLinkId !== art) setPreset(deepLinkId as PresetId);
    writeDeepLink(presetToParams(presets, deepLinkId));
  }, [hydrated, deepLinkId, art, setPreset]);
  useEffect(() => {
    controls?.transform({ flip: { x: flipX, y: flipY }, rotate });
  }, [controls, flipX, flipY, rotate]);
  useEffect(() => {
    controls?.mask(mask);
  }, [controls, mask]);

  const disabled = !sourceTrack;
  // The loopback call sends what the preview shows: the effect output on web
  // (a generated track), the source track with effects applied in place on native.
  const call = useLoopbackCall(displayTrack ?? sourceTrack, callOn);
  const onReset = () => {
    reset();
    setFlipX(false);
    setFlipY(false);
    setRotate(0);
  };

  // Mounted only after hydration: the ControlForms seed at mount, so waiting
  // lets the restored patches merge over the baked uniforms in the sliders.
  const tunerPanel = hydrated ? (
    <PresetControlPanel
      presets={presets}
      value={art}
      patches={art ? patches[art] : undefined}
      disabled={disabled}
      onPatch={(patch) => {
        if (art && controls) {
          setPatch(art, patch);
          controls.kaleidoscope(art, [patch] as PatchesFor<typeof presets, PresetId>);
        }
      }}
    />
  ) : null;

  return (
    <KaleidoscopeThemeProvider>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: 16 + insets.bottom }]}
      >
        <View style={styles.container}>
          <Text style={styles.title}>react-native-webrtc-kaleidoscope</Text>
          <Text style={styles.subtitle}>demo · kaleidoscope · transform · mask</Text>
          <Text style={styles.buildLine}>{BUILD_LINE}</Text>

          <VideoPreview track={displayTrack ?? sourceTrack} />

          <View style={styles.callRow}>
            <Pressable
              testID="demo-loopback-call"
              accessibilityRole="switch"
              accessibilityState={{ checked: callOn, disabled }}
              disabled={disabled}
              onPress={() => setCallOn((on) => !on)}
              style={styles.resetBtn}
            >
              <Text style={styles.resetText}>
                {callOn ? 'End loopback call' : 'Start loopback call'}
              </Text>
            </Pressable>
            {Platform.OS !== 'web' && (
              <Pressable
                testID="demo-switch-camera"
                accessibilityRole="button"
                disabled={disabled}
                onPress={() => {
                  // Same track, other camera: the bound effects stay on the track.
                  const next = facing === 'user' ? 'environment' : 'user';
                  sourceTrack?.applyConstraints({ facingMode: next }).then(
                    () => setFacing(next),
                    (err: unknown) => console.warn('kaleidoscope demo: camera switch failed', err),
                  );
                }}
                style={styles.resetBtn}
              >
                <Text style={styles.resetText}>
                  {facing === 'user' ? 'Use back camera' : 'Use front camera'}
                </Text>
              </Pressable>
            )}
            <Text testID="demo-loopback-status" style={styles.statusLine}>
              {callStatusLine(call)}
            </Text>
          </View>
          {call.status === 'connected' && (
            <View style={styles.received}>
              <Text style={styles.sectionTitle}>received by the peer</Text>
              <VideoPreview track={call.received} />
            </View>
          )}

          {stream.status === 'pending' && (
            <Text style={styles.statusLine}>requesting camera permission…</Text>
          )}
          {stream.status === 'error' && (
            <Text style={styles.errorLine}>camera error: {stream.error.message}</Text>
          )}
          {stream.status === 'idle' && Platform.OS !== 'web' && (
            <Text style={styles.statusLine}>initializing camera…</Text>
          )}

          <View style={styles.sections}>
            <Section title="kaleidoscope" flex={4}>
              <PresetBookMenu
                presets={presets}
                value={art}
                onSelect={(id) => {
                  setPreset(id);
                  writeDeepLink(id ? presetToParams(presets, id) : null);
                }}
                disabled={disabled}
                renderTile={renderDemoTile}
                className="rounded-xl bg-neutral-900 p-3"
              />
              <View style={styles.tuner}>{tunerPanel}</View>
            </Section>

            <View style={styles.rightColumn}>
              <TransformControlPanel
                flip={{ x: flipX, y: flipY }}
                rotate={rotate}
                disabled={disabled}
                onChange={(t) => {
                  setFlipX(t.flip?.x ?? false);
                  setFlipY(t.flip?.y ?? false);
                  setRotate(t.rotate ?? 0);
                }}
              />
              <MaskControlPanel
                hardness={mask.hardness}
                threshold={mask.threshold}
                disabled={disabled}
                onChange={setMask}
              />
              <Pressable onPress={onReset} style={styles.resetBtn}>
                <Text style={styles.resetText}>Reset</Text>
              </Pressable>
            </View>
          </View>

          <Footer />
        </View>
      </ScrollView>
    </KaleidoscopeThemeProvider>
  );
}

const MAX_WIDTH = 1280;

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: '#0b0b0b' },
  scrollContent: { padding: 16, paddingTop: 48, alignItems: 'center' },
  container: { width: '100%', maxWidth: MAX_WIDTH, gap: 16 },
  title: { color: '#fff', fontSize: 20, fontWeight: '600' },
  subtitle: { color: '#888', fontSize: 14 },
  buildLine: {
    color: '#5a5a5a',
    fontSize: 11,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }),
  },
  statusLine: { color: '#888', fontSize: 12 },
  callRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  received: { gap: 8 },
  errorLine: { color: '#ff6666', fontSize: 12 },
  sections: { flexDirection: 'row', flexWrap: 'wrap', gap: 24, marginTop: 8 },
  section: { minWidth: 240, gap: 8 },
  rightColumn: { flex: 1, minWidth: 240, gap: 24 },
  sectionTitle: {
    color: '#aaa',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  tuner: { marginTop: 12, gap: 12 },
  resetBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#222',
    borderRadius: 6,
  },
  resetText: { color: '#aaa', fontSize: 12, fontWeight: '600' },
});
