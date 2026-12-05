// MediaPipeTasksCommon (a dependency of the MediaPipeTasksVision pod this
// library brings in) force-loads its graph archive through the conditional
// `OTHER_LDFLAGS[sdk=iphonesimulator*]` and `OTHER_LDFLAGS[sdk=iphoneos*]` keys
// of `user_target_xcconfig`. CocoaPods treats those keys as singular: when a
// second pod sets the same key to a different value (@sentry/react-native 8
// does, to force-load Sentry), it warns "Can't merge user_target_xcconfig" and
// writes NEITHER value, and the app link fails on undefined `mediapipe::`
// symbols. The block below rebuilds each conditional key as the union of every
// pod's value and rewrites the aggregate xcconfigs, so both archives load.

const BEGIN =
  '# react-native-webrtc-kaleidoscope: merge conditional OTHER_LDFLAGS (managed, begin)';
const END = '# react-native-webrtc-kaleidoscope: merge conditional OTHER_LDFLAGS (managed, end)';

/** The Ruby the block runs, with `installer` standing for the hook's argument. */
const rubyLines = (installer: string): string[] => [
  BEGIN,
  `${installer}.aggregate_targets.each do |aggregate|`,
  '  merged = Hash.new { |hash, key| hash[key] = [] }',
  '  aggregate.pod_targets.each do |pod_target|',
  '    pod_target.spec_consumers.each do |consumer|',
  '      consumer.user_target_xcconfig.each do |key, value|',
  "        merged[key] << value if key.start_with?('OTHER_LDFLAGS[sdk=')",
  '      end',
  '    end',
  '  end',
  '  next if merged.empty?',
  '  aggregate.xcconfigs.each do |config_name, xcconfig|',
  '    merged.each do |key, values|',
  "      flags = values.map { |value| value.sub('$(inherited)', '').strip }.reject(&:empty?).uniq",
  "      xcconfig.attributes[key] = (['$(inherited)'] + flags).join(' ')",
  '    end',
  '    xcconfig.save_as(aggregate.xcconfig_path(config_name))',
  '  end',
  'end',
  END,
];

// `post_install do |installer|`, capturing the indentation and the argument name.
const POST_INSTALL = /^([ \t]*)post_install\s+do\s+\|\s*(\w+)\s*\|\s*$/;

/**
 * Insert the merge block as the first statement of the Podfile's `post_install`
 * hook. Returns the patched contents, the input unchanged when the block is
 * already current, or null when the Podfile has no `post_install` hook to
 * extend (CocoaPods allows only one, so a second cannot be appended safely; the
 * caller warns and points at the README). A stale block from an older version of
 * this plugin is replaced in place, so re-running prebuild upgrades it.
 */
export function patchPodfileLinkerFlags(contents: string): string | null {
  const lines = contents.split('\n');

  const begin = lines.findIndex((line) => line.trim() === BEGIN);
  if (begin !== -1) {
    const end = lines.findIndex((line, index) => index > begin && line.trim() === END);
    // An unterminated block means someone edited inside our markers; leave it.
    if (end === -1) return contents;
    lines.splice(begin, end - begin + 1);
  }

  const hook = lines.findIndex((line) => POST_INSTALL.test(line));
  if (hook === -1) return begin === -1 ? null : contents;

  const [, indent = '', installer = 'installer'] = POST_INSTALL.exec(lines[hook] ?? '') ?? [];
  const block = rubyLines(installer).map((line) => `${indent}  ${line}`);
  lines.splice(hook + 1, 0, ...block);
  return lines.join('\n');
}
