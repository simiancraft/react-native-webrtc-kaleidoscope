/**
 * Repository config for the burn-down-github-issues skill
 * (https://github.com/simiancraft/simiancraft-skills), which works this repository's issues through
 * draft pull requests. Everything true of this repository lives here. Run from the repo root:
 *
 *   bun run <skill-dir>/loop.ts --dry-run
 */
import pkg from './package.json' with { type: 'json' };

type ExportTarget = string | Record<string, string>;

/**
 * One alias per package export, from the specifier the demo writes to the source file its bundler
 * reaches: the react-native condition where there is one, else the built file's source. An exact
 * alias per subpath, since a subpath such as `composites/clouds/controls` names
 * `clouds.controls.tsx`, which no directory prefix can express. The longest prefix wins, so
 * `composites/wizard-tower-night` is not read as `composites/wizard-tower`.
 */
function exportAliases(): Array<{ prefix: string; dir: string }> {
  return Object.entries(pkg.exports as Record<string, ExportTarget>).map(([key, target]) => {
    const file =
      typeof target === 'string'
        ? target
        : (target['react-native'] ?? target.default ?? target.require);
    const source = file.startsWith('./dist/')
      ? file.slice('./dist/'.length).replace(/\.js$/, '')
      : file.slice('./'.length);
    return { prefix: `${pkg.name}${key.slice('.'.length)}`, dir: source };
  });
}

export default {
  /** The main-protection ruleset requires these two; Release, Codecov, and CodeQL are not required. */
  requiredChecks: ['Lint, Typecheck, Test', 'Build demo bundle'],

  /** Installed apps that open a check suite on every push and run nothing in it (queued, zero runs, on #156). */
  idleCheckSuiteApps: ['expo', 'simiancraft-banana-bot', 'claude'],

  /** Every open issue is in scope. */
  ageDays: 3650,
  maxPoints: 3,
  /** One lane: native work shares this machine's emulators and Gradle daemon. */
  concurrency: 1,

  /**
   * The agents this repository seats, by tier: premium authors and judges code, workhorse triages
   * and confirms. Roster order is preference; an agent whose CLI is not installed is skipped.
   */
  roster: [
    { seat: 'codex:gpt-6.3-astra', tier: 'premium' },
    { seat: 'claude:claude-fable-5-2', tier: 'premium' },
    { seat: 'agy:gemini-4-carbon-high', tier: 'premium' },
    { seat: 'codex:gpt-6-astra', tier: 'workhorse' },
    { seat: 'claude:claude-opus-5-5', tier: 'workhorse' },
    { seat: 'agy:gemini-4-neon-high', tier: 'workhorse' },
  ],
  seats: {
    appraiser: 'tier:workhorse',
    confirmer: 'tier:workhorse',
    callback: 'tier:workhorse',
    walker: 'tier:workhorse',
    worker: 'tier:premium',
    reviewer: 'tier:premium',
    carver: 'tier:premium',
    carveConfirmer: 'tier:premium',
  },
  panel: {
    // Premium first; workhorse keeps a panel of three reachable when only two makers' CLIs are installed.
    seats: ['tier:premium', 'tier:workhorse'],
    maxPanels: 2,
    effort: 'high',
  },

  project: {
    name: 'react-native-webrtc-kaleidoscope',
    repo: 'simiancraft/react-native-webrtc-kaleidoscope',
    remote: 'origin',
    baseBranch: 'main',
    evidenceBranch: '__evidence_locker__',
    /**
     * CI's check job, less the shader drift step, then the demo's web export that "Build demo bundle"
     * runs. Building the shaders rewrites the iOS .metalsrc files, whose spirv-cross output varies by
     * toolchain, and would leave the lane dirty; the required CI check still runs the drift gate. The
     * demo installs with npm, never bun, so the library stays a symlink inside it.
     */
    checkCommand:
      'bun run lint && bun run typecheck && bun run typecheck:test && bun run check:react-compiler && bun run build && bun run check:package && bun run check:knip && bun test --coverage --coverage-reporter=lcov && (cd demo && npm ci --no-audit --no-fund && GITHUB_PAGES=true npx expo export -p web)',
    installCommand: 'bun install --frozen-lockfile',
    conventionDocs: ['AGENTS.md', 'CONTRIBUTING.md', 'PATTERNS.md'],
    sizingScale:
      'the Fibonacci point scale (1, 2, 3, 5, 8, ...), where 1 is one effect, control, or single-platform fix with its test and docs, and 2 is a change that spans two platforms',
    sharedServices: [
      'the npm registry',
      'the GitHub Pages demo site',
      'Android emulators and devices attached to this machine',
      'the Expo dev server on port 8081',
    ],
    portBase: 45000,
    portSpan: 1000,
    /**
     * The library's own imports are relative. The demo imports it by package name and subpath, which
     * its bundler resolves through the package's exports, so each export is an alias to the file it
     * names; see exportAliases below.
     */
    pathAliases: exportAliases(),
    sourceExtensions: ['.ts', '.tsx', '.js', '.jsx'],
    /**
     * What every proof depends on that no TypeScript import reaches: manifests and lockfiles, type,
     * lint, and release config, the config plugin, the native modules, whose Kotlin and Swift the
     * import walk cannot follow, the catalog, which codegen and the prebuild plugin read by
     * constructed path, the build scripts, and the demo's build config. The import walk follows no
     * platform variant either, so every `.web.ts(x)` file and the web driver invalidate too.
     */
    alwaysInvalidates: [
      'package.json',
      'bun.lock',
      'bunfig.toml',
      'tsconfig',
      'biome.jsonc',
      'knip.json',
      'eslint.config.mjs',
      'tools/lint/',
      'codecov.yml',
      '.releaserc.json',
      '.github/workflows/',
      'app.plugin.js',
      'expo-module.config.json',
      'plugin/',
      'android/',
      'ios/',
      'catalog/',
      '.web.ts',
      '.web.tsx',
      'web-driver/',
      'scripts/build-shaders.ts',
      'scripts/build-plugin.ts',
      'scripts/copy-assets.ts',
      'demo/package.json',
      'demo/package-lock.json',
      'demo/.npmrc',
      'demo/app.config.js',
      'demo/metro.config.js',
      'demo/babel.config.js',
      'demo/tailwind.config.js',
      'demo/tsconfig.json',
      'demo/bunfig.toml',
    ],
    /** semantic-release rewrites the changelog on every releasing merge; the version bump is recognized automatically. */
    releaseArtifacts: ['CHANGELOG.md'],
    touchPaths: {
      migration: [],
      ci: ['.github/workflows/', '.releaserc.json'],
    },
    worktreeRoot: '../.react-native-webrtc-kaleidoscope-loop',
  },
};
