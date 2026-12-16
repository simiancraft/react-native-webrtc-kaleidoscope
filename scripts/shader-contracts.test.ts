// The shader contract drift gate: GLSL uniform reflection, contract-type
// reflection, the per-shader diff, and the catalog walk, plus one run over the
// real catalog so `bun test` fails on drift even without the shader toolchain.

import { afterAll, describe, expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { UniformControl } from '../catalog/shaders/_shared/types';
import {
  checkCatalog,
  controlsSide,
  diffShader,
  formatDrift,
  GENERATIVE_HOST_BINDINGS,
  HOST_BINDINGS_BY_SHADER,
  reflectUniforms,
  reflectUniformsType,
  ShaderContractError,
  typeSide,
} from './shader-contracts';

const PLASMA_FRAG = `// header comment: uniform float uCommented;
#version 300 es
precision highp float;
uniform float uTime;       // seconds
uniform vec2 uResolution;
uniform vec3 uColorA;
uniform float uSpeed;
in highp vec2 vUv;
out vec4 oColor;
void main() { oColor = vec4(uColorA * uSpeed, 1.0); }
`;

const PLASMA_CONTROLS: readonly UniformControl[] = [
  { name: 'uColorA', kind: 'color', default: [0, 0.3, 0.6], doc: 'Color.' },
  { name: 'uSpeed', kind: 'float', default: 0.3, min: 0, max: 2, step: 0.01, doc: 'Rate.' },
];

const PLASMA_TYPE = `
/** Typed uniforms. */
export type PlasmaUniforms = {
  /** First color; a } in a comment is ignored. */
  readonly uColorA: RGB;
  /** Rate. */
  readonly uSpeed: number;
};
`;

const plasmaUniforms = reflectUniforms(PLASMA_FRAG, 'plasma.frag');
const plasmaType = reflectUniformsType(PLASMA_TYPE, 'plasma.ts');

const diffPlasma = (controls: readonly UniformControl[], typeSource = PLASMA_TYPE) => {
  const { typeName, members } = reflectUniformsType(typeSource, 'plasma.ts');
  return diffShader(
    'plasma',
    'plasma.frag',
    plasmaUniforms,
    [controlsSide('PLASMA_CONTROLS', controls), typeSide(typeName, members)],
    GENERATIVE_HOST_BINDINGS,
  );
};

describe('reflectUniforms', () => {
  test('reads names, types, and lines, skipping comments', () => {
    expect(plasmaUniforms).toEqual([
      { name: 'uTime', type: 'float', line: 4 },
      { name: 'uResolution', type: 'vec2', line: 5 },
      { name: 'uColorA', type: 'vec3', line: 6 },
      { name: 'uSpeed', type: 'float', line: 7 },
    ]);
  });

  test('reads precision qualifiers, declarator lists, arrays, and multi-line declarations', () => {
    const src = [
      '#define POINTS 4',
      '#define MOTE_SPEED 0.06',
      '/* uniform float uBlockCommented; */',
      'uniform highp float uA, uB;',
      'uniform vec2 uPoly[4];',
      'uniform mediump vec2 uQuad [ POINTS ];',
      'uniform vec3',
      '  uSplit;',
    ].join('\n');
    expect(reflectUniforms(src, 'x.frag')).toEqual([
      { name: 'uA', type: 'float', line: 4 },
      { name: 'uB', type: 'float', line: 4 },
      { name: 'uPoly', type: 'vec2[4]', line: 5 },
      { name: 'uQuad', type: 'vec2[4]', line: 6 },
      { name: 'uSplit', type: 'vec3', line: 7 },
    ]);
  });

  test('ignores a directive that mentions uniform, and accepts code after #endif', () => {
    const src =
      '#define DECL uniform float uHidden;\n#ifdef X\nfloat k;\n#endif\nuniform float uAfter;';
    expect(reflectUniforms(src, 'x.frag')).toEqual([{ name: 'uAfter', type: 'float', line: 5 }]);
  });

  test.each([
    ['uniform Block { float uA; };', 'x.frag:1: uniform blocks are not supported'],
    [
      'uniform float uA = 1.0;',
      "x.frag:1: cannot read uniform declaration 'uniform float uA = 1.0'",
    ],
    ['uniform float;', "x.frag:1: cannot read uniform declaration 'uniform float'"],
    [
      'uniform vec2 uPoly[N];',
      "x.frag:1: array length 'N' of uniform uPoly is not an integer or #define",
    ],
    ['#ifdef HQ\nuniform float uA;\n#endif', 'x.frag:2: uniform inside a preprocessor conditional'],
    ['uniform float uA', 'x.frag:1: uniform declaration has no terminating semicolon'],
    ['uniform float uA;\nuniform vec3 uA;', 'x.frag:2: uniform uA is declared twice'],
  ])('fails closed on %p', (src, message) => {
    expect(() => reflectUniforms(src, 'x.frag')).toThrow(new ShaderContractError(message));
  });
});

describe('reflectUniformsType', () => {
  test('reads the members of the one Uniforms type', () => {
    expect(plasmaType).toEqual({
      typeName: 'PlasmaUniforms',
      members: [
        { name: 'uColorA', tsType: 'RGB' },
        { name: 'uSpeed', tsType: 'number' },
      ],
    });
  });

  test('reads optional and non-readonly members', () => {
    const src =
      'export type FooUniforms = {\n  uA?: number;\n  readonly uPoly: readonly number[];\n};';
    expect(reflectUniformsType(src, 'foo.ts').members).toEqual([
      { name: 'uA', tsType: 'number' },
      { name: 'uPoly', tsType: 'readonly number[]' },
    ]);
  });

  test.each([
    ['export type Foo = {\n  readonly uA: number;\n};', 0],
    [`${PLASMA_TYPE}\n${PLASMA_TYPE}`, 2],
  ])('fails closed unless exactly one Uniforms type is present (%#)', (src, found) => {
    expect(() => reflectUniformsType(src, 'foo.ts')).toThrow(
      new ShaderContractError(
        `foo.ts: expected exactly one flat 'export type <Name>Uniforms = { ... };', found ${found}`,
      ),
    );
  });

  test('fails closed on a member it cannot read', () => {
    const src = 'export type FooUniforms = {\n  readonly uA number;\n};';
    expect(() => reflectUniformsType(src, 'foo.ts')).toThrow(
      new ShaderContractError("foo.ts: cannot read FooUniforms member 'readonly uA number'"),
    );
  });
});

describe('contract sides', () => {
  test('each control kind maps to the GLSL type the hosts upload', () => {
    const side = controlsSide('X_CONTROLS', [
      { name: 'uF', kind: 'float', default: 1, min: 0, max: 1, step: 0.1, doc: '' },
      { name: 'uS', kind: 'switch', default: 1, doc: '' },
      { name: 'uC', kind: 'color', default: [1, 1, 1], doc: '' },
      { name: 'uP', kind: 'polygon', default: [0, 0, 1, 0, 0, 1], points: 3, doc: '' },
    ]);
    expect(side.entries.map((e) => [e.option, e.expects, e.declares])).toEqual([
      ['uF', 'float', "float (kind 'float')"],
      ['uS', 'float', "float (kind 'switch')"],
      ['uC', 'vec3', "vec3 (kind 'color')"],
      ['uP', 'vec2[3]', "vec2[3] (kind 'polygon')"],
    ]);
  });

  test('each TypeScript value type maps to GLSL; an unknown one maps to nothing', () => {
    const side = typeSide('XUniforms', [
      { name: 'uN', tsType: 'number' },
      { name: 'uC', tsType: 'RGB' },
      { name: 'uP', tsType: 'readonly number[]' },
      { name: 'uB', tsType: 'boolean' },
    ]);
    expect(side.entries.map((e) => [e.option, e.expects, e.declares])).toEqual([
      ['uN', 'float', 'float (number)'],
      ['uC', 'vec3', 'vec3 (RGB)'],
      ['uP', 'vec2[]', 'vec2[] (readonly number[])'],
      ['uB', null, 'boolean (no GLSL mapping)'],
    ]);
  });
});

describe('diffShader', () => {
  test('a matching contract has no drift; host uniforms are not options', () => {
    expect(diffPlasma(PLASMA_CONTROLS)).toEqual([]);
  });

  test('a uniform missing from the contract is reported on each side that lacks it', () => {
    const controls = PLASMA_CONTROLS.filter((c) => c.name !== 'uSpeed');
    const type = PLASMA_TYPE.replace('  readonly uSpeed: number;\n', '');
    expect(diffPlasma(controls, type).map(formatDrift)).toEqual([
      'plasma: uniform uSpeed: declared in the shader but missing from the contract (plasma.frag: float; PLASMA_CONTROLS: absent)',
      'plasma: uniform uSpeed: declared in the shader but missing from the contract (plasma.frag: float; PlasmaUniforms: absent)',
    ]);
  });

  test('an extra option the shader does not declare is reported', () => {
    const controls: readonly UniformControl[] = [
      ...PLASMA_CONTROLS,
      { name: 'uGlow', kind: 'float', default: 1, min: 0, max: 2, step: 0.1, doc: '' },
    ];
    expect(diffPlasma(controls).map(formatDrift)).toEqual([
      "plasma: uniform uGlow: in the contract but not declared in the shader (plasma.frag: absent; PLASMA_CONTROLS: float (kind 'float'))",
    ]);
  });

  test('a type mismatch names both sides', () => {
    const controls: readonly UniformControl[] = [
      { name: 'uColorA', kind: 'float', default: 1, min: 0, max: 1, step: 0.1, doc: '' },
      { name: 'uSpeed', kind: 'float', default: 0.3, min: 0, max: 2, step: 0.01, doc: 'Rate.' },
    ];
    const type = PLASMA_TYPE.replace('uSpeed: number', 'uSpeed: RGB');
    expect(diffPlasma(controls, type)).toEqual([
      {
        shader: 'plasma',
        uniform: 'uColorA',
        problem: 'type-mismatch',
        shaderSide: 'plasma.frag: vec3',
        contractSide: "PLASMA_CONTROLS: float (kind 'float')",
      },
      {
        shader: 'plasma',
        uniform: 'uSpeed',
        problem: 'type-mismatch',
        shaderSide: 'plasma.frag: float',
        contractSide: 'PlasmaUniforms: vec3 (RGB)',
      },
    ]);
    expect(diffPlasma(controls, type).map(formatDrift)[0]).toBe(
      "plasma: uniform uColorA: type mismatch (plasma.frag: vec3; PLASMA_CONTROLS: float (kind 'float'))",
    );
  });

  test('a polygon pins its point count; the Uniforms type accepts any vec2 array', () => {
    const uniforms = reflectUniforms('uniform vec2 uPoly[4];', 'beam.frag');
    const polygon = (points: number): UniformControl => ({
      name: 'uPoly',
      kind: 'polygon',
      default: [],
      points,
      doc: '',
    });
    const sides = (points: number) => [
      controlsSide('BEAM_CONTROLS', [polygon(points)]),
      typeSide('BeamUniforms', [{ name: 'uPoly', tsType: 'readonly number[]' }]),
    ];
    const diff = (points: number) =>
      diffShader('beam', 'beam.frag', uniforms, sides(points), GENERATIVE_HOST_BINDINGS);
    expect(diff(4)).toEqual([]);
    expect(diff(3).map(formatDrift)).toEqual([
      "beam: uniform uPoly: type mismatch (beam.frag: vec2[4]; BEAM_CONTROLS: vec2[3] (kind 'polygon'))",
    ]);
  });

  test('a contract option the host binds, or a host uniform of the wrong type, is reported', () => {
    const uniforms = reflectUniforms('uniform vec2 uTime;\nuniform float uSpeed;', 'x.frag');
    const sides = [
      typeSide('XUniforms', [
        { name: 'uTime', tsType: 'number' },
        { name: 'uSpeed', tsType: 'number' },
      ]),
    ];
    expect(
      diffShader('x', 'x.frag', uniforms, sides, GENERATIVE_HOST_BINDINGS).map(formatDrift),
    ).toEqual([
      'x: uniform uTime: the host binds this uniform with a different type (x.frag: vec2; host binds: float)',
      'x: uniform uTime: the host binds this uniform itself, so it cannot be a contract option (x.frag: vec2; XUniforms: float (number))',
    ]);
  });

  test('a host-renamed option checks against the uniform it uploads to', () => {
    const blur = HOST_BINDINGS_BY_SHADER.blur ?? GENERATIVE_HOST_BINDINGS;
    const uniforms = reflectUniforms(
      'uniform sampler2D uTex;\nuniform vec2 uDir;\nuniform float uSigma;',
      'composite-blur.frag',
    );
    const ok = [typeSide('BlurUniforms', [{ name: 'sigma', tsType: 'number' }])];
    const bad = [typeSide('BlurUniforms', [{ name: 'sigma', tsType: 'RGB' }])];
    expect(diffShader('blur', 'composite-blur.frag', uniforms, ok, blur)).toEqual([]);
    expect(diffShader('blur', 'composite-blur.frag', uniforms, bad, blur).map(formatDrift)).toEqual(
      [
        'blur: uniform uSigma (option sigma): type mismatch (composite-blur.frag: float; BlurUniforms: vec3 (RGB))',
      ],
    );
  });

  test('an option named like an Object.prototype member is not mistaken for a binding', () => {
    const sides = [typeSide('XUniforms', [{ name: 'toString', tsType: 'number' }])];
    expect(
      diffShader('x', 'x.frag', [], sides, GENERATIVE_HOST_BINDINGS).map((d) => d.problem),
    ).toEqual(['missing-from-shader']);
  });
});

describe('checkCatalog', () => {
  const roots: string[] = [];
  afterAll(() => {
    for (const root of roots) rmSync(root, { recursive: true, force: true });
  });

  // A throwaway catalog: one folder per entry, each file written verbatim.
  const catalog = (shaders: Record<string, Record<string, string>>): string => {
    const root = mkdtempSync(join(tmpdir(), 'shader-contracts-'));
    roots.push(root);
    for (const [name, files] of Object.entries(shaders)) {
      mkdirSync(join(root, name));
      for (const [file, body] of Object.entries(files)) writeFileSync(join(root, name, file), body);
    }
    return root;
  };
  const contract = (controls: string): string =>
    `${PLASMA_TYPE}\nexport const PLASMA_CONTROLS = ${controls};\nexport const NOT_CONTROLS = 1;\n`;
  const goodControls = JSON.stringify(PLASMA_CONTROLS);

  test('walks every shader folder, skipping _shared and loose files', async () => {
    const root = catalog({
      _shared: { 'passthrough.vert': '' },
      plasma: { 'plasma.frag': PLASMA_FRAG, 'plasma.ts': contract(goodControls) },
    });
    writeFileSync(join(root, 'README.md'), '');
    expect(await checkCatalog(root)).toEqual({ checked: ['plasma'], drift: [] });
  });

  test('reports drift found in a contract', async () => {
    const root = catalog({
      plasma: { 'plasma.frag': PLASMA_FRAG, 'plasma.ts': contract('[]') },
    });
    const { drift } = await checkCatalog(root);
    expect(drift.map((d) => `${d.uniform} ${d.problem} ${d.contractSide}`)).toEqual([
      'uColorA missing-from-contract PLASMA_CONTROLS: absent',
      'uSpeed missing-from-contract PLASMA_CONTROLS: absent',
    ]);
  });

  test.each([
    [{ 'plasma.ts': '' }, 'plasma: expected exactly one .frag, found 0'],
    [{ 'a.frag': '', 'b.frag': '' }, 'plasma: expected exactly one .frag, found 2'],
    [{ 'plasma.frag': PLASMA_FRAG }, 'plasma: missing its contract plasma.ts'],
    [
      { 'plasma.frag': PLASMA_FRAG, 'plasma.ts': 'export const PLASMA = [];' },
      'plasma.ts: expected exactly one exported *_CONTROLS array, found 0',
    ],
    [
      {
        'plasma.frag': PLASMA_FRAG,
        'plasma.ts': 'export const A_CONTROLS = [];\nexport const B_CONTROLS = [];',
      },
      'plasma.ts: expected exactly one exported *_CONTROLS array, found 2',
    ],
  ])('fails closed on a malformed shader folder (%#)', async (files, message) => {
    await expect(checkCatalog(catalog({ plasma: files }))).rejects.toThrow(
      new ShaderContractError(message),
    );
  });

  test('the real catalog: every shader contract matches its GLSL uniforms', async () => {
    const shadersDir = join(import.meta.dir, '..', 'catalog', 'shaders');
    const folders = readdirSync(shadersDir).filter(
      (f) => !f.startsWith('_') && statSync(join(shadersDir, f)).isDirectory(),
    );
    const { checked, drift } = await checkCatalog(shadersDir);
    expect(drift.map(formatDrift)).toEqual([]);
    expect(checked).toEqual(folders.sort());
    expect(checked.length).toBeGreaterThan(0);
  });
});
