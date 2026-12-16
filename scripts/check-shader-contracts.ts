#!/usr/bin/env bun
// Shader contract drift gate (part of `check:shaders`): exits 1 when any catalog
// shader's TypeScript contract disagrees with the uniforms its GLSL declares.
// Needs no shader toolchain; the logic lives in ./shader-contracts.ts.

import { join } from 'node:path';
import { checkCatalog, formatDrift } from './shader-contracts';

const SHADERS_DIR = join(import.meta.dir, '..', 'catalog', 'shaders');

async function main(): Promise<void> {
  const { checked, drift } = await checkCatalog(SHADERS_DIR);
  if (drift.length > 0) {
    console.error(
      `Shader contract drift: ${drift.length} problem(s) across ${checked.length} shader(s)`,
    );
    for (const d of drift) console.error(`  ${formatDrift(d)}`);
    process.exit(1);
  }
  console.log(`Shader contracts match their GLSL uniforms (${checked.length} shaders)`);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
