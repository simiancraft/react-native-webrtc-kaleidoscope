#!/usr/bin/env bun
// Write a new catalog shader's contract skeleton:
//   bun run scaffold:shader-contract <name>
// reads the one .frag in catalog/shaders/<name>/ and writes <name>.ts beside it, with
// the shader's uniform names and types and placeholder defaults, ranges, and
// docs. Never overwrites an existing contract. Step 2 of "Adding a shader" in
// catalog/shaders/README.md.

import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { renderContractSkeleton } from './shader-contract-skeleton';
import { reflectUniforms } from './shader-contracts';

const ROOT = join(import.meta.dir, '..');

const main = (): void => {
  const name = process.argv[2];
  if (!name || process.argv.length > 3) {
    console.error('usage: bun run scaffold:shader-contract <name>');
    process.exit(2);
  }
  const dir = join(ROOT, 'catalog', 'shaders', name);
  const frags = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.frag')) : [];
  const [frag] = frags;
  if (frags.length !== 1 || !frag) {
    console.error(
      `${relative(ROOT, dir)} must hold exactly one .frag (found ${frags.length}); write the shader first`,
    );
    process.exit(1);
  }
  const fragPath = join(dir, frag);
  const contractPath = join(dir, `${name}.ts`);
  if (existsSync(contractPath)) {
    console.error(`${relative(ROOT, contractPath)} already exists; not overwriting it`);
    process.exit(1);
  }
  const uniforms = reflectUniforms(readFileSync(fragPath, 'utf8'), frag);
  writeFileSync(contractPath, renderContractSkeleton(name, frag, uniforms));
  console.log(
    `wrote ${relative(ROOT, contractPath)}; replace its placeholder defaults, ranges, and docs`,
  );
};

try {
  main();
} catch (err: unknown) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}
