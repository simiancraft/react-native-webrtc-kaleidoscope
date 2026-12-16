// Shader contract drift gate. Every catalog shader ships a hand-authored
// TypeScript contract (`<name>/<name>.ts`: the `<Name>Uniforms` type and the
// `<NAME>_CONTROLS` descriptor) beside its GLSL. Nothing ties the two together,
// so a uniform added to the .frag without a contract entry, or a contract entry
// whose type no longer matches, drifts silently. This module reflects each
// shader's `uniform` declarations from the GLSL and diffs them, by name and base
// type, against BOTH halves of the contract. `check:shaders` runs it through
// scripts/check-shader-contracts.ts; the unit tests run it over the real catalog.
//
// Only names and types are reflectable. Ranges, defaults, optionality, and
// semantics (this vec3 is a color) stay authored in the contract; see
// catalog/shaders/README.md ("The contract drift gate").
//
// Reflection is a dependency-free parse of the GLSL source, not SPIRV-Cross. The
// iOS transpile toolchain (glslangValidator, spirv-cross) is CI-only by design,
// so a parse keeps the gate runnable by `bun test` on any machine, and it reads
// DECLARED uniforms, where SPIR-V reflection after spirv-opt reports only the
// active ones. The parse fails closed: any `uniform` it cannot read throws.

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { UniformControl } from '../catalog/shaders/_shared/types';

/** A `uniform` declaration reflected from a shader's GLSL. */
export type ReflectedUniform = {
  readonly name: string;
  /** The GLSL type, with the length for an array: `float`, `vec3`, `vec2[4]`. */
  readonly type: string;
  /** 1-based source line of the declaration. */
  readonly line: number;
};

/** One option of a contract side, mapped to the GLSL type it requires. */
type ContractEntry = {
  /** The option key (a `_CONTROLS` name or a `Uniforms` type member). */
  readonly option: string;
  /** The GLSL type the option binds to; `vec2[]` is any vec2 array; null if unmappable. */
  readonly expects: string | null;
  /** How the contract declares it, for messages: `vec3 (kind 'color')`, `float (number)`. */
  readonly declares: string;
};

/** One half of a contract: the `_CONTROLS` descriptor or the `Uniforms` type. */
type ContractSide = {
  /** The export or type name, for messages: `PLASMA_CONTROLS`, `PlasmaUniforms`. */
  readonly label: string;
  readonly entries: readonly ContractEntry[];
};

/**
 * What the runtime binds for a shader without consulting its contract. Derived
 * from the three hosts, which agree: web `web-driver/effects/composite.ts`,
 * Android `effects/CompositeFactory.kt`, iOS `effects/CompositeProcessor.swift`.
 */
export type HostBindings = {
  /** Uniforms the host sets itself (never an authored option), name to GLSL type. */
  readonly host: Readonly<Record<string, string>>;
  /** Contract option to the uniform the host uploads it to, where the names differ. */
  readonly renamed: Readonly<Record<string, string>>;
};

/** Every generative layer: the host sets the clock and the framebuffer size. */
export const GENERATIVE_HOST_BINDINGS: HostBindings = {
  host: { uTime: 'float', uResolution: 'vec2' },
  renamed: {},
};

/**
 * Shaders the host drives with its own program instead of the generative path.
 * `blur` runs the two-pass gaussian: the host binds the input texture and the
 * per-pass texel step, and uploads the contract's `sigma` to `uSigma`.
 */
export const HOST_BINDINGS_BY_SHADER: Readonly<Record<string, HostBindings>> = {
  blur: { host: { uTex: 'sampler2D', uDir: 'vec2' }, renamed: { sigma: 'uSigma' } },
};

/** A disagreement between a shader's GLSL and its contract. */
export type Drift = {
  readonly shader: string;
  /** The shader uniform; `uSigma (option sigma)` when the host renames the option. */
  readonly uniform: string;
  readonly problem:
    | 'missing-from-contract'
    | 'missing-from-shader'
    | 'type-mismatch'
    | 'host-bound'
    | 'host-type-mismatch';
  /** The GLSL side, e.g. `plasma.frag: vec3` or `plasma.frag: absent`. */
  readonly shaderSide: string;
  /** The contract side, e.g. `PLASMA_CONTROLS: float (kind 'float')`. */
  readonly contractSide: string;
};

const PROBLEM_TEXT: Readonly<Record<Drift['problem'], string>> = {
  'missing-from-contract': 'declared in the shader but missing from the contract',
  'missing-from-shader': 'in the contract but not declared in the shader',
  'type-mismatch': 'type mismatch',
  'host-bound': 'the host binds this uniform itself, so it cannot be a contract option',
  'host-type-mismatch': 'the host binds this uniform with a different type',
};

/** One line naming the shader, the uniform, and both sides. */
export const formatDrift = (d: Drift): string =>
  `${d.shader}: uniform ${d.uniform}: ${PROBLEM_TEXT[d.problem]} (${d.shaderSide}; ${d.contractSide})`;

/** The catalog is malformed, or a source cannot be read; the gate cannot run. */
export class ShaderContractError extends Error {
  override name = 'ShaderContractError';
}

// Blank out comments but keep every newline, so offsets still map to lines.
const stripComments = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, (m) => m.replace(/[^\n]/g, ' '));

const lineAt = (text: string, index: number): number => text.slice(0, index).split('\n').length;

/**
 * Reflect every `uniform` declaration in a GLSL source. Handles precision
 * qualifiers, comma-separated declarators, multi-line declarations, and array
 * lengths given as a literal or a `#define`d integer. Throws on anything it
 * cannot read: a uniform block, an initializer, a declaration inside a
 * preprocessor conditional (its presence depends on defines the gate does not
 * evaluate), an unresolved array length, or a repeated name.
 */
export const reflectUniforms = (source: string, file: string): readonly ReflectedUniform[] => {
  function fail(line: number, why: string): never {
    throw new ShaderContractError(`${file}:${line}: ${why}`);
  }
  const defines = new Map<string, number>();
  // conditional[line] is true for a 1-based line inside an #if/#ifdef/#ifndef.
  const conditional: boolean[] = [];
  let depth = 0;
  // Pass 1: read integer #defines (array lengths), mark lines inside conditional
  // blocks, and blank every directive so a `#define X uniform ...` is never
  // scanned as a declaration.
  const lines = stripComments(source).split('\n');
  for (const [i, text] of lines.entries()) {
    conditional[i + 1] = depth > 0;
    const directive = /^\s*#\s*(\w+)\s*(.*)$/.exec(text);
    if (!directive) continue;
    const [, keyword, rest = ''] = directive;
    if (keyword === 'if' || keyword === 'ifdef' || keyword === 'ifndef') depth += 1;
    if (keyword === 'endif') depth -= 1;
    const define = /^(\w+)\s+(\d+)\s*$/.exec(rest);
    if (keyword === 'define' && define?.[1] && define[2]) {
      defines.set(define[1], Number(define[2]));
    }
    lines[i] = ' '.repeat(text.length);
  }
  const code = lines.join('\n');

  const uniforms: ReflectedUniform[] = [];
  for (const match of code.matchAll(/\buniform\b/g)) {
    const line = lineAt(code, match.index);
    if (conditional[line]) fail(line, 'uniform inside a preprocessor conditional');
    const end = code.indexOf(';', match.index);
    if (end < 0) fail(line, 'uniform declaration has no terminating semicolon');
    const decl = code.slice(match.index, end).replace(/\s+/g, ' ').trim();
    if (decl.includes('{')) fail(line, 'uniform blocks are not supported');
    const head = /^uniform (?:(?:highp|mediump|lowp) )?([A-Za-z_]\w*) (.+)$/.exec(decl);
    if (!head?.[1] || !head[2]) fail(line, `cannot read uniform declaration '${decl}'`);
    const baseType = head[1];
    for (const declarator of head[2].split(',')) {
      const parts = /^([A-Za-z_]\w*)(?: ?\[ ?(\w+) ?\])?$/.exec(declarator.trim());
      if (!parts?.[1]) fail(line, `cannot read uniform declaration '${decl}'`);
      const name = parts[1];
      const size = parts[2];
      let type = baseType;
      if (size !== undefined) {
        const length = /^\d+$/.test(size) ? Number(size) : defines.get(size);
        if (length === undefined) {
          fail(line, `array length '${size}' of uniform ${name} is not an integer or #define`);
        }
        type = `${baseType}[${length}]`;
      }
      if (uniforms.some((u) => u.name === name)) fail(line, `uniform ${name} is declared twice`);
      uniforms.push({ name, type, line });
    }
  }
  return uniforms;
};

/** A member of a contract's `<Name>Uniforms` type. */
export type TypeMember = { readonly name: string; readonly tsType: string };

/**
 * Read the members of the one `export type <Name>Uniforms = { ... };` in a
 * contract's source. The contracts are flat, Biome-formatted object types of
 * `readonly uX: T;` members; anything else (no such type, two of them, a nested
 * object, an unreadable member) throws instead of guessing.
 */
export const reflectUniformsType = (
  source: string,
  file: string,
): { readonly typeName: string; readonly members: readonly TypeMember[] } => {
  const blocks = [...stripComments(source).matchAll(/export type (\w+Uniforms) = \{([^}]*)\};/g)];
  const [block] = blocks;
  if (blocks.length !== 1 || !block?.[1]) {
    throw new ShaderContractError(
      `${file}: expected exactly one flat 'export type <Name>Uniforms = { ... };', found ${blocks.length}`,
    );
  }
  const typeName = block[1];
  const members = (block[2] ?? '')
    .split(';')
    .map((m) => m.replace(/\s+/g, ' ').trim())
    .filter((m) => m.length > 0)
    .map((member) => {
      const parts = /^(?:readonly )?(\w+)\??: (.+)$/.exec(member);
      if (!parts?.[1] || !parts[2]) {
        throw new ShaderContractError(`${file}: cannot read ${typeName} member '${member}'`);
      }
      return { name: parts[1], tsType: parts[2] };
    });
  return { typeName, members };
};

/** The `_CONTROLS` half: each kind maps to the GLSL type every host uploads it as. */
export const controlsSide = (label: string, controls: readonly UniformControl[]): ContractSide => ({
  label,
  entries: controls.map((c) => {
    // Scalars upload as glUniform1f on every host, so a switch is a float too.
    const expects =
      c.kind === 'color' ? 'vec3' : c.kind === 'polygon' ? `vec2[${c.points}]` : 'float';
    return { option: c.name, expects, declares: `${expects} (kind '${c.kind}')` };
  }),
});

// The TypeScript value types a contract uses, to the GLSL they bind. A polygon
// is a flat number array whose length the type cannot carry, so it accepts any
// vec2 array; the `_CONTROLS` side pins the point count.
const TS_TO_GLSL: Readonly<Record<string, string>> = {
  number: 'float',
  RGB: 'vec3',
  'readonly number[]': 'vec2[]',
};

/** The `Uniforms` type half. An unknown TypeScript type maps to nothing and reports as a mismatch. */
export const typeSide = (label: string, members: readonly TypeMember[]): ContractSide => ({
  label,
  entries: members.map((m) => {
    const expects = TS_TO_GLSL[m.tsType] ?? null;
    const declares = expects ? `${expects} (${m.tsType})` : `${m.tsType} (no GLSL mapping)`;
    return { option: m.name, expects, declares };
  }),
});

const accepts = (expects: string | null, actual: string): boolean =>
  expects === actual || (expects === 'vec2[]' && /^vec2\[\d+\]$/.test(actual));

/**
 * Diff a shader's reflected uniforms against each side of its contract. Host
 * uniforms are left out of the authored set; one declared with a type other
 * than the host binds is reported once, independent of the sides.
 */
export const diffShader = (
  shader: string,
  file: string,
  uniforms: readonly ReflectedUniform[],
  sides: readonly ContractSide[],
  bindings: HostBindings,
): readonly Drift[] => {
  // Own keys only, so an option named like an Object.prototype member never matches.
  const own = (record: Readonly<Record<string, string>>, key: string): string | undefined =>
    Object.hasOwn(record, key) ? record[key] : undefined;
  const isHost = (name: string): boolean => own(bindings.host, name) !== undefined;
  const problemFor = (
    target: string,
    found: ReflectedUniform | undefined,
    expects: string | null,
  ): Drift['problem'] | null => {
    if (isHost(target)) return 'host-bound';
    if (!found) return 'missing-from-shader';
    return accepts(expects, found.type) ? null : 'type-mismatch';
  };
  const drift: Drift[] = [];
  for (const u of uniforms) {
    const hostType = own(bindings.host, u.name);
    if (hostType !== undefined && hostType !== u.type) {
      drift.push({
        shader,
        uniform: u.name,
        problem: 'host-type-mismatch',
        shaderSide: `${file}: ${u.type}`,
        contractSide: `host binds: ${hostType}`,
      });
    }
  }
  for (const side of sides) {
    const covered = new Set<string>();
    for (const entry of side.entries) {
      const target = own(bindings.renamed, entry.option) ?? entry.option;
      const uniform = target === entry.option ? target : `${target} (option ${entry.option})`;
      const found = uniforms.find((u) => u.name === target);
      const shaderSide = `${file}: ${found ? found.type : 'absent'}`;
      const contractSide = `${side.label}: ${entry.declares}`;
      covered.add(target);
      const problem = problemFor(target, found, entry.expects);
      if (problem) drift.push({ shader, uniform, problem, shaderSide, contractSide });
    }
    for (const u of uniforms) {
      if (isHost(u.name) || covered.has(u.name)) continue;
      drift.push({
        shader,
        uniform: u.name,
        problem: 'missing-from-contract',
        shaderSide: `${file}: ${u.type}`,
        contractSide: `${side.label}: absent`,
      });
    }
  }
  return drift;
};

/**
 * Run the gate over a shader catalog directory: every folder not starting with
 * `_` is one shader holding exactly one `.frag` and its `<name>.ts` contract,
 * which exports exactly one `*_CONTROLS` array and one `*Uniforms` type. Throws
 * on a malformed folder; returns the shaders checked and every drift found.
 */
export const checkCatalog = async (
  shadersDir: string,
): Promise<{ readonly checked: readonly string[]; readonly drift: readonly Drift[] }> => {
  const names = readdirSync(shadersDir)
    .filter((entry) => !entry.startsWith('_') && statSync(join(shadersDir, entry)).isDirectory())
    .sort();
  const drift: Drift[] = [];
  for (const name of names) {
    const dir = join(shadersDir, name);
    const frags = readdirSync(dir).filter((f) => f.endsWith('.frag'));
    const [frag] = frags;
    if (frags.length !== 1 || !frag) {
      throw new ShaderContractError(`${name}: expected exactly one .frag, found ${frags.length}`);
    }
    const contractFile = `${name}.ts`;
    const contractPath = join(dir, contractFile);
    if (!existsSync(contractPath)) {
      throw new ShaderContractError(`${name}: missing its contract ${contractFile}`);
    }
    const contract: Record<string, unknown> = await import(contractPath);
    const controls = Object.entries(contract).filter(
      ([key, value]) => key.endsWith('_CONTROLS') && Array.isArray(value),
    );
    const [only] = controls;
    if (controls.length !== 1 || !only) {
      throw new ShaderContractError(
        `${contractFile}: expected exactly one exported *_CONTROLS array, found ${controls.length}`,
      );
    }
    const [controlsLabel, controlsValue] = only;
    const { typeName, members } = reflectUniformsType(
      readFileSync(contractPath, 'utf8'),
      contractFile,
    );
    const uniforms = reflectUniforms(readFileSync(join(dir, frag), 'utf8'), frag);
    const sides = [
      controlsSide(controlsLabel, controlsValue as readonly UniformControl[]),
      typeSide(typeName, members),
    ];
    const bindings = HOST_BINDINGS_BY_SHADER[name] ?? GENERATIVE_HOST_BINDINGS;
    drift.push(...diffShader(name, frag, uniforms, sides, bindings));
  }
  return { checked: names, drift };
};
