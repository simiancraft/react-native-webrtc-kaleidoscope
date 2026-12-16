import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { init, PACKAGE_NAME, PRESET_BOOK_FILENAME } from './init';
import { PRESET_BOOK_TEMPLATE } from './preset-book-template';

let root: string;
let out: string[];
let err: string[];
const io = {
  out: (line: string) => out.push(line),
  err: (line: string) => err.push(line),
};

const write = (name: string, text: string) => fs.writeFileSync(path.join(root, name), text);
const read = (name: string) => fs.readFileSync(path.join(root, name), 'utf8');

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaleidoscope-init-'));
  write('package.json', '{ "name": "app" }\n');
  out = [];
  err = [];
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

describe('the preset book', () => {
  test('is written from the template when absent', () => {
    expect(init(root, io)).toBe(0);
    expect(read(PRESET_BOOK_FILENAME)).toBe(PRESET_BOOK_TEMPLATE);
    expect(out).toContain(`  created  ${PRESET_BOOK_FILENAME}`);
  });

  test('is never overwritten when it already exists', () => {
    const curated = "export const presets = { mine: { name: 'Mine' } };\n";
    write(PRESET_BOOK_FILENAME, curated);
    expect(init(root, io)).toBe(0);
    expect(init(root, io)).toBe(0);
    expect(read(PRESET_BOOK_FILENAME)).toBe(curated);
    expect(out.filter((line) => line.startsWith('  kept     kaleidoscope'))).toHaveLength(2);
    expect(out.some((line) => line.startsWith('  created'))).toBe(false);
  });

  test('is not written outside a project root', () => {
    fs.rmSync(path.join(root, 'package.json'));
    expect(init(root, io)).toBe(1);
    expect(fs.existsSync(path.join(root, PRESET_BOOK_FILENAME))).toBe(false);
    expect(err[0]).toContain('No package.json');
  });
});

describe('app.json', () => {
  test('gets the plugin entry exactly once, keeping its other entries and indentation', () => {
    write(
      'app.json',
      '{\n    "expo": {\n        "name": "app",\n        "plugins": ["expo-router"]\n    }\n}\n',
    );
    expect(init(root, io)).toBe(0);
    expect(init(root, io)).toBe(0);
    const text = read('app.json');
    expect(JSON.parse(text)).toEqual({
      expo: { name: 'app', plugins: ['expo-router', PACKAGE_NAME] },
    });
    expect(text).toStartWith('{\n    "expo": {\n        "name": "app",');
    expect(text).toEndWith('}\n');
    expect(out).toContain(`  updated  app.json (added "${PACKAGE_NAME}" to expo.plugins)`);
    expect(out).toContain(`  kept     app.json (expo.plugins already lists "${PACKAGE_NAME}")`);
  });

  test('gains a plugins list when it has none', () => {
    write('app.json', '{"expo":{"name":"app"}}');
    init(root, io);
    expect(read('app.json')).toBe(
      `{\n  "expo": {\n    "name": "app",\n    "plugins": [\n      "${PACKAGE_NAME}"\n    ]\n  }\n}`,
    );
  });

  test('without an expo key is edited at its root, as Expo reads it', () => {
    write('app.json', '{ "name": "app" }\n');
    init(root, io);
    expect(JSON.parse(read('app.json'))).toEqual({ name: 'app', plugins: [PACKAGE_NAME] });
  });

  test('already wired with options or a subpath is left alone', () => {
    for (const entry of [[PACKAGE_NAME, {}], `${PACKAGE_NAME}/app.plugin.js`]) {
      const text = `${JSON.stringify({ expo: { plugins: [entry] } })}\n`;
      write('app.json', text);
      init(root, io);
      expect(read('app.json')).toBe(text);
    }
  });

  test.each([
    ['{ "expo": { /* comment */ } }', 'it is not plain JSON'],
    ['[]', 'its top level is not an object'],
    ['{ "expo": "app" }', 'its "expo" value is not an object'],
    ['{ "expo": { "plugins": "expo-router" } }', 'its expo.plugins value is not an array'],
  ])('%s is left untouched and the entry is printed', (text, reason) => {
    write('app.json', text);
    expect(init(root, io)).toBe(0);
    expect(read('app.json')).toBe(text);
    expect(out.join('\n')).toContain(`app.json was left untouched: ${reason}`);
    expect(out).toContain(`             "${PACKAGE_NAME}",`);
  });

  test('app.config.json is the static config Expo reads first', () => {
    write('app.config.json', '{ "expo": {} }');
    write('app.json', '{ "expo": {} }');
    init(root, io);
    expect(JSON.parse(read('app.config.json')).expo.plugins).toEqual([PACKAGE_NAME]);
    expect(read('app.json')).toBe('{ "expo": {} }');
  });
});

describe('a code app config', () => {
  test.each(['app.config.ts', 'app.config.js'])(
    '%s is never edited; the entry is printed',
    (name) => {
      const code = `export default { expo: { name: 'app' } };\n`;
      write(name, code);
      write('app.json', '{ "expo": {} }');
      expect(init(root, io)).toBe(0);
      expect(read(name)).toBe(code);
      expect(read('app.json')).toBe('{ "expo": {} }');
      expect(out).toContain(`  manual   ${name} is code, so init does not edit it.`);
      expect(out).toContain(`             "${PACKAGE_NAME}",`);
      expect(out.join('\n')).toContain('list it first');
    },
  );

  test('missing altogether gets the entry printed, and no config is created', () => {
    init(root, io);
    expect(out).toContain('  manual   No app config found (app.json or app.config.ts).');
    expect(fs.readdirSync(root).sort()).toEqual([PRESET_BOOK_FILENAME, 'package.json']);
  });
});
