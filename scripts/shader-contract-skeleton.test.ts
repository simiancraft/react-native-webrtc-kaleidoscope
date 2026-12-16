// The contract skeleton: a skeleton written from any catalog shader's `.frag`
// passes the drift gate unedited, host-bound uniforms stay out of it, and a
// uniform no contract kind binds is refused.

import { afterAll, describe, expect, test } from 'bun:test';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  constantName,
  pascalName,
  renderContractSkeleton,
  skeletonOptions,
} from './shader-contract-skeleton';
import { checkCatalog, reflectUniforms, ShaderContractError } from './shader-contracts';

const CATALOG = join(import.meta.dir, '..', 'catalog', 'shaders');
const tempDirs: string[] = [];
afterAll(() => {
  for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true });
});

const frag = (body: string): string =>
  `#version 300 es\nprecision highp float;\n${body}\nout vec4 o;\nvoid main() { o = vec4(1.0); }\n`;

describe('names', () => {
  test('kebab shader names become the contract export names', () => {
    expect(pascalName('light-beams-and-motes')).toBe('LightBeamsAndMotes');
    expect(constantName('light-beams-and-motes')).toBe('LIGHT_BEAMS_AND_MOTES');
    expect(pascalName('plasma')).toBe('Plasma');
  });
});

describe('skeletonOptions', () => {
  test('maps float, vec3, and vec2[N] and drops the generative host uniforms', () => {
    const uniforms = reflectUniforms(
      frag(
        'uniform float uTime;\nuniform vec2 uResolution;\nuniform vec3 uTint;\nuniform float uSpeed;\nuniform vec2 uPoly[3];',
      ),
      'x.frag',
    );
    expect(skeletonOptions('x', 'x.frag', uniforms)).toEqual([
      { name: 'uTint', kind: 'color' },
      { name: 'uSpeed', kind: 'float' },
      { name: 'uPoly', kind: 'polygon', points: 3 },
    ]);
  });

  test("names a renamed host upload by its option: blur's uSigma is sigma", () => {
    const uniforms = reflectUniforms(
      frag('uniform sampler2D uTex;\nuniform vec2 uDir;\nuniform float uSigma;'),
      'blur.frag',
    );
    expect(skeletonOptions('blur', 'blur.frag', uniforms)).toEqual([
      { name: 'sigma', kind: 'float' },
    ]);
  });

  test('refuses a uniform no contract kind binds, naming its line', () => {
    const uniforms = reflectUniforms(frag('uniform int uCount;'), 'x.frag');
    expect(() => skeletonOptions('x', 'x.frag', uniforms)).toThrow(ShaderContractError);
    expect(() => skeletonOptions('x', 'x.frag', uniforms)).toThrow(
      /x\.frag:3: uniform uCount is int/,
    );
  });
});

describe('renderContractSkeleton', () => {
  test('imports RGB only when a color option needs it', () => {
    const plain = renderContractSkeleton(
      'x',
      'x.frag',
      reflectUniforms(frag('uniform float uSpeed;'), 'x.frag'),
    );
    expect(plain).not.toContain('RGB');
    const colored = renderContractSkeleton(
      'x',
      'x.frag',
      reflectUniforms(frag('uniform vec3 uTint;'), 'x.frag'),
    );
    expect(colored).toContain("import type { RGB } from '../../../src/lib/primitives.types';");
    expect(colored).toContain('readonly uTint: RGB;');
  });

  test('a shader with only host uniforms gets an empty type and list the gate accepts', async () => {
    const source = frag('uniform float uTime;\nuniform vec2 uResolution;');
    const skeleton = renderContractSkeleton(
      'bare',
      'bare.frag',
      reflectUniforms(source, 'bare.frag'),
    );
    expect(skeleton).toContain('export type BareUniforms = {};');
    expect(skeleton).toContain('export const BARE_CONTROLS: readonly UniformControl[] = [];');
    const scratch = mkdtempSync(join(tmpdir(), 'kld-skeleton-'));
    tempDirs.push(scratch);
    mkdirSync(join(scratch, 'bare'));
    writeFileSync(join(scratch, 'bare', 'bare.frag'), source);
    writeFileSync(join(scratch, 'bare', 'bare.ts'), skeleton);
    expect(await checkCatalog(scratch)).toEqual({ checked: ['bare'], drift: [] });
  });

  test('a skeleton from every catalog shader passes the drift gate unedited', async () => {
    const shaders = readdirSync(CATALOG).filter(
      (e) => !e.startsWith('_') && statSync(join(CATALOG, e)).isDirectory(),
    );
    const scratch = mkdtempSync(join(tmpdir(), 'kld-skeleton-'));
    tempDirs.push(scratch);
    for (const name of shaders) {
      // blur's source is composite-blur.frag; the gate takes the folder's one .frag.
      const fragFile = readdirSync(join(CATALOG, name)).find((f) => f.endsWith('.frag')) ?? '';
      const source = readFileSync(join(CATALOG, name, fragFile), 'utf8');
      mkdirSync(join(scratch, name));
      writeFileSync(join(scratch, name, fragFile), source);
      writeFileSync(
        join(scratch, name, `${name}.ts`),
        renderContractSkeleton(name, fragFile, reflectUniforms(source, fragFile)),
      );
    }
    const { checked, drift } = await checkCatalog(scratch);
    expect(checked).toEqual([...shaders].sort());
    expect(drift).toEqual([]);
  });
});
