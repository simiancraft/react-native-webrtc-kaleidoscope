#!/usr/bin/env node
// The package's bin (`npx react-native-webrtc-kaleidoscope init`). `bun run build`
// compiles cli/ to CommonJS at dist/cli/, which package.json "bin" points at;
// the logic lives in run.ts and init.ts, where the tests reach it.

import { run } from './run';

process.exitCode = run(process.argv.slice(2), {
  cwd: process.cwd(),
  out: (line) => console.log(line),
  err: (line) => console.error(line),
});
