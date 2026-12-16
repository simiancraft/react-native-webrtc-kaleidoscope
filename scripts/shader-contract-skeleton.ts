// Contract skeleton: the starting `<name>.ts` for a new catalog shader, written
// from the uniforms its `.frag` declares. Names and types come from the same
// reflection the drift gate uses, so a fresh skeleton passes
// `check:shader-contracts` as written; defaults, ranges, and docs are
// placeholders for the author to replace. The CLI is
// scripts/scaffold-shader-contract.ts.

import {
  GENERATIVE_HOST_BINDINGS,
  HOST_BINDINGS_BY_SHADER,
  type ReflectedUniform,
  ShaderContractError,
} from './shader-contracts';

/** One authored option of the skeleton, typed from its uniform. */
type SkeletonOption =
  | { readonly name: string; readonly kind: 'float' }
  | { readonly name: string; readonly kind: 'color' }
  | { readonly name: string; readonly kind: 'polygon'; readonly points: number };

const words = (name: string): readonly string[] => name.split(/[^A-Za-z0-9]+/).filter(Boolean);

/** `light-beams-and-motes` to `LightBeamsAndMotes`. */
export const pascalName = (name: string): string =>
  words(name)
    .map((w) => w[0]?.toUpperCase() + w.slice(1))
    .join('');

/** `light-beams-and-motes` to `LIGHT_BEAMS_AND_MOTES`. */
export const constantName = (name: string): string =>
  words(name)
    .map((w) => w.toUpperCase())
    .join('_');

/**
 * The authored options of a shader: its reflected uniforms minus what the host
 * binds itself, each mapped to the contract kind every host uploads it as. A
 * uniform the host renames keeps the option's name (`blur`'s `uSigma` is the
 * option `sigma`). A type no contract kind binds throws, as the gate would.
 */
export const skeletonOptions = (
  shader: string,
  file: string,
  uniforms: readonly ReflectedUniform[],
): readonly SkeletonOption[] => {
  const bindings = HOST_BINDINGS_BY_SHADER[shader] ?? GENERATIVE_HOST_BINDINGS;
  const optionFor = new Map(Object.entries(bindings.renamed).map(([opt, uni]) => [uni, opt]));
  return uniforms
    .filter((u) => !(u.name in bindings.host))
    .map((u): SkeletonOption => {
      const name = optionFor.get(u.name) ?? u.name;
      if (u.type === 'float') return { name, kind: 'float' };
      if (u.type === 'vec3') return { name, kind: 'color' };
      const polygon = /^vec2\[(\d+)\]$/.exec(u.type);
      if (polygon?.[1]) return { name, kind: 'polygon', points: Number(polygon[1]) };
      throw new ShaderContractError(
        `${file}:${u.line}: uniform ${u.name} is ${u.type}, which no contract kind binds; declare it float, vec3, or vec2[N]`,
      );
    });
};

const TS_TYPE: Readonly<Record<SkeletonOption['kind'], string>> = {
  float: 'number',
  color: 'RGB',
  polygon: 'readonly number[]',
};

const controlLines = (o: SkeletonOption): readonly string[] => {
  const head = [`    name: '${o.name}',`, `    kind: '${o.kind}',`];
  const doc = `    doc: 'TODO: what ${o.name} does.',`;
  if (o.kind === 'float') {
    return [...head, '    default: 0.5,', '    min: 0,', '    max: 1,', '    step: 0.01,', doc];
  }
  if (o.kind === 'color') return [...head, '    default: [1, 1, 1],', doc];
  const zeros = new Array(o.points * 2).fill(0).join(', ');
  return [...head, `    default: [${zeros}],`, `    points: ${o.points},`, doc];
};

/** The skeleton `<name>.ts` source for a catalog shader's reflected uniforms. */
export const renderContractSkeleton = (
  shader: string,
  frag: string,
  uniforms: readonly ReflectedUniform[],
): string => {
  const options = skeletonOptions(shader, frag, uniforms);
  const typeName = `${pascalName(shader)}Uniforms`;
  const controlsName = `${constantName(shader)}_CONTROLS`;
  const imports = [
    ...(options.some((o) => o.kind === 'color')
      ? ["import type { RGB } from '../../../src/lib/primitives.types';"]
      : []),
    "import type { UniformControl } from '../_shared/types';",
  ];
  const members = options.map((o) => `  readonly ${o.name}: ${TS_TYPE[o.kind]};`);
  // A shader with no options still needs the type the gate reads; Biome bans a
  // bare {} type, so the empty one carries its suppression and the reason.
  const typeLine =
    members.length > 0
      ? `export type ${typeName} = {\n${members.join('\n')}\n};`
      : `// biome-ignore lint/complexity/noBannedTypes: this shader has no authored options.\nexport type ${typeName} = {};`;
  const controls =
    options.length > 0
      ? `[\n${options.map((o) => `  {\n${controlLines(o).join('\n')}\n  },`).join('\n')}\n]`
      : '[]';
  return `// ${shader} layer-shader contract: typed uniforms + control descriptor.
// Scaffolded from ${frag} by \`bun run scaffold:shader-contract ${shader}\`.
// The names and types match the shader's uniforms; replace each default, range,
// and doc with real values. \`bun run check:shader-contracts\` keeps names and
// types in step with ${frag} from here on.
${imports.join('\n')}

/** Typed uniforms for the \`${shader}\` layer shader. */
${typeLine}

/** The \`${shader}\` shader's tunable uniforms. */
export const ${controlsName}: readonly UniformControl[] = ${controls};
`;
};
