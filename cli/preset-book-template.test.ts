// Drift gates for the scaffolded preset book. The template is a string, so the
// compiler never sees its imports; these tests pin them to what the package
// ships and run the prebuild's own parser over it.

import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PACKAGE_NAME, PRESET_BOOK_FILENAME } from './init';
import { PRESET_BOOK_TEMPLATE } from './preset-book-template';

// The parser as consumers run it: the committed plugin/build (drift-gated
// against plugin/src by check:plugin), typed from its source. Loading the
// build, not the source, also keeps plugin/src out of this suite's coverage.
const { collectReferencedAssets, PRESET_BOOK_FILENAME: PLUGIN_BOOK_FILENAME } =
  require('../plugin/build/lib/preset-book') as typeof import('../plugin/src/lib/preset-book');

const repoRoot = path.resolve(import.meta.dir, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8')) as {
  name: string;
  exports: Record<string, unknown>;
};

// Every `import { X } from '<package>/<subpath>'` in the template.
const imports = [...PRESET_BOOK_TEMPLATE.matchAll(/^import \{ (\w+) \} from '([^']+)';$/gm)].map(
  ([, name, specifier]) => ({ name: name as string, specifier: specifier as string }),
);

const BACKGROUND_IDS = [
  'office-dark',
  'office-light',
  'home-dark',
  'home-light',
  'landscape-dark',
  'landscape-light',
  'sci-fi-light',
  'oceanscape-dark',
];

describe('the preset book template', () => {
  test('is written where the prebuild plugin reads it, for this package', () => {
    expect(PRESET_BOOK_FILENAME).toBe(PLUGIN_BOOK_FILENAME);
    expect(PACKAGE_NAME).toBe(pkg.name);
  });

  test('lists every packaged composite', () => {
    const composites = fs.readdirSync(path.join(repoRoot, 'catalog/composites')).sort();
    const imported = imports
      .map(({ specifier }) => /\/composites\/([\w-]+)$/.exec(specifier)?.[1])
      .filter((name) => name !== undefined)
      .sort();
    expect(imported).toEqual(composites);
  });

  test('imports only names the package exports at those subpaths', () => {
    expect(imports.length).toBeGreaterThan(0);
    for (const { name, specifier } of imports) {
      const subpath = specifier.replace(`${pkg.name}/`, './');
      expect(pkg.exports).toHaveProperty([subpath]);
      // ./composites/<name> -> catalog/composites/<name>/<name>.ts;
      // ./images/<category>/<leaf> -> catalog/images/<category>/<leaf>.ts.
      const [, tree, rest] = /^\.\/(composites|images)\/(.+)$/.exec(subpath) ?? [];
      const source =
        tree === 'composites'
          ? path.join(repoRoot, 'catalog/composites', `${rest}`, `${rest}.ts`)
          : path.join(repoRoot, 'catalog/images', `${rest}.ts`);
      expect(fs.readFileSync(source, 'utf8')).toContain(`export const ${name}`);
    }
  });

  describe('under the prebuild parser', () => {
    let projectRoot: string;
    beforeEach(() => {
      projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kaleidoscope-template-'));
      fs.mkdirSync(path.join(projectRoot, 'node_modules'));
      fs.symlinkSync(repoRoot, path.join(projectRoot, 'node_modules', pkg.name), 'dir');
      fs.writeFileSync(path.join(projectRoot, PRESET_BOOK_FILENAME), PRESET_BOOK_TEMPLATE);
    });
    afterEach(() => fs.rmSync(projectRoot, { recursive: true, force: true }));

    test('resolves every image and composite thumbnail without a warning', () => {
      const warn = spyOn(console, 'warn').mockImplementation(() => {});
      try {
        const assets = collectReferencedAssets(projectRoot);
        expect(warn).not.toHaveBeenCalled();
        expect(assets).not.toBeNull();
        const ids = assets?.images.map(({ id }) => id) ?? [];
        expect(ids).toEqual(expect.arrayContaining(BACKGROUND_IDS));
        for (const image of assets?.images ?? []) expect(image.srcPath).not.toBeNull();
        expect(assets?.thumbs).toHaveLength(
          fs.readdirSync(path.join(repoRoot, 'catalog/composites')).length,
        );
      } finally {
        warn.mockRestore();
      }
    });
  });
});
