/**
 * Repository config for the burn-down-github-issues skill
 * (https://github.com/simiancraft/simiancraft-skills), which works this repository's issues through
 * draft pull requests. Everything true of this repository lives here. Run from the repo root:
 *
 *   bun run <skill-dir>/loop.ts --dry-run
 */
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
      'bun run lint && bun run typecheck && bun run typecheck:test && bun run check:react-compiler && bun run build && bun run check:package && bun run check:knip && bun test && (cd demo && npm ci --no-audit --no-fund && GITHUB_PAGES=true npx expo export -p web)',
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
     * The library's own imports are relative. The demo imports it by package name, through
     * demo/tsconfig.json's path and the package's exports; each subpath that lands in src/ resolves
     * through the bare entry, and the rest point into catalog/, which invalidates everything anyway.
     */
    pathAliases: [
      {
        prefix: 'react-native-webrtc-kaleidoscope/preset-book-menu',
        dir: 'src/components/preset-book-menu',
      },
      {
        prefix: 'react-native-webrtc-kaleidoscope/preset-control-panel',
        dir: 'src/components/preset-control-panel',
      },
      { prefix: 'react-native-webrtc-kaleidoscope/images', dir: 'catalog/images' },
      { prefix: 'react-native-webrtc-kaleidoscope/composites', dir: 'catalog/composites' },
      { prefix: 'react-native-webrtc-kaleidoscope/shaders', dir: 'catalog/shaders' },
      { prefix: 'react-native-webrtc-kaleidoscope', dir: 'src' },
    ],
    sourceExtensions: ['.ts', '.tsx', '.js', '.jsx'],
    /**
     * What every proof depends on that no TypeScript import reaches: manifests and lockfiles, type,
     * lint, and release config, the config plugin, the native modules, whose Kotlin and Swift the
     * import walk cannot follow, the catalog, which codegen and the prebuild plugin read by
     * constructed path, the build scripts, and the demo's build config.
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
      'scripts/build-shaders.ts',
      'scripts/build-plugin.ts',
      'scripts/copy-assets.ts',
      'demo/package.json',
      'demo/package-lock.json',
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
