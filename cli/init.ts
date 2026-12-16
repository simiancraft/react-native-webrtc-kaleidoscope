// The `init` command: scaffold a consumer's preset book and wire the config
// plugin. Additive only. It creates the book when it does not exist, appends one
// plugin entry to a JSON app config, and prints instructions for everything
// else. It never overwrites a file, never edits a code config
// (app.config.ts/js), and never touches app source.

import fs from 'node:fs';
import path from 'node:path';
import { PRESET_BOOK_TEMPLATE } from './preset-book-template';

export const PACKAGE_NAME = 'react-native-webrtc-kaleidoscope';

/** The exact file the prebuild plugin reads (plugin/src/lib/preset-book.ts). */
export const PRESET_BOOK_FILENAME = 'kaleidoscope.preset-book.ts';

// Expo's own lookup (@expo/config getConfigFilePaths): a dynamic app.config.*
// takes precedence; the static config is app.config.json, else app.json.
const DYNAMIC_CONFIG_FILENAMES = ['.ts', '.mts', '.cts', '.mjs', '.cjs', '.js'].map(
  (ext) => `app.config${ext}`,
);
const STATIC_CONFIG_FILENAMES = ['app.config.json', 'app.json'];

type Print = (line: string) => void;

/** Where init writes: its normal output and its errors. */
export type InitIo = { readonly out: Print; readonly err: Print };

/** Scaffold `projectRoot`; returns the process exit code. */
export function init(projectRoot: string, io: InitIo): number {
  // The prebuild only reads the book beside package.json; a book written into a
  // subfolder would typecheck, run on web, and ship no images on native.
  if (!fs.existsSync(path.join(projectRoot, 'package.json'))) {
    io.err(
      `No package.json in ${projectRoot}. Run init from your app's project root, the folder that holds package.json and your app config.`,
    );
    return 1;
  }
  io.out(`${PACKAGE_NAME} init`);
  writePresetBook(projectRoot, io.out);
  wireConfigPlugin(projectRoot, io.out);
  io.out('');
  io.out('Next: run `npx expo prebuild` so the native build bundles the images the book');
  io.out("references, then import { presets } from './kaleidoscope.preset-book'.");
  return 0;
}

function writePresetBook(projectRoot: string, print: Print): void {
  const bookPath = path.join(projectRoot, PRESET_BOOK_FILENAME);
  if (fs.existsSync(bookPath)) {
    print(`  kept     ${PRESET_BOOK_FILENAME} (already exists; init never overwrites it)`);
    return;
  }
  // 'wx' refuses an existing file even if one appears after the check above.
  fs.writeFileSync(bookPath, PRESET_BOOK_TEMPLATE, { flag: 'wx' });
  print(`  created  ${PRESET_BOOK_FILENAME}`);
}

function wireConfigPlugin(projectRoot: string, print: Print): void {
  const dynamicConfig = DYNAMIC_CONFIG_FILENAMES.find((name) =>
    fs.existsSync(path.join(projectRoot, name)),
  );
  if (dynamicConfig) {
    printPluginEntry(`${dynamicConfig} is code, so init does not edit it.`, print);
    return;
  }
  const staticConfig = STATIC_CONFIG_FILENAMES.find((name) =>
    fs.existsSync(path.join(projectRoot, name)),
  );
  if (!staticConfig) {
    printPluginEntry('No app config found (app.json or app.config.ts).', print);
    return;
  }
  const edit = addPluginEntry(path.join(projectRoot, staticConfig));
  if (edit.kind === 'refused') {
    printPluginEntry(`${staticConfig} was left untouched: ${edit.reason}.`, print);
  } else if (edit.kind === 'added') {
    print(`  updated  ${staticConfig} (added "${PACKAGE_NAME}" to ${edit.listPath})`);
  } else {
    print(`  kept     ${staticConfig} (${edit.listPath} already lists "${PACKAGE_NAME}")`);
  }
}

function printPluginEntry(why: string, print: Print): void {
  print(`  manual   ${why}`);
  print('           Add this entry to the expo.plugins list in your app config:');
  print(`             "${PACKAGE_NAME}",`);
  print('           If your react-native-webrtc fork ships its own config plugin, list it first.');
}

type PluginEdit =
  | { readonly kind: 'added' | 'present'; readonly listPath: string }
  | { readonly kind: 'refused'; readonly reason: string };

type JsonObject = { [key: string]: unknown };

const isJsonObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// A plugin entry is a name or a [name, props] tuple; the name may also be a
// path into the package (e.g. 'react-native-webrtc-kaleidoscope/app.plugin.js').
const namesThisPlugin = (entry: unknown): boolean => {
  const name = Array.isArray(entry) ? entry[0] : entry;
  return typeof name === 'string' && (name === PACKAGE_NAME || name.startsWith(`${PACKAGE_NAME}/`));
};

/** Append the plugin to a JSON app config's plugins list, once. */
function addPluginEntry(configPath: string): PluginEdit {
  const text = fs.readFileSync(configPath, 'utf8');
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch {
    return { kind: 'refused', reason: 'it is not plain JSON (comments or trailing commas?)' };
  }
  if (!isJsonObject(root)) {
    return { kind: 'refused', reason: 'its top level is not an object' };
  }
  // Expo reads the `expo` object when present, else the root itself.
  const hasExpoKey = root.expo !== undefined;
  const expo = hasExpoKey ? root.expo : root;
  const listPath = hasExpoKey ? 'expo.plugins' : 'plugins';
  if (!isJsonObject(expo)) {
    return { kind: 'refused', reason: 'its "expo" value is not an object' };
  }
  const plugins = expo.plugins ?? [];
  if (!Array.isArray(plugins)) {
    return { kind: 'refused', reason: `its ${listPath} value is not an array` };
  }
  if (plugins.some(namesThisPlugin)) return { kind: 'present', listPath };
  expo.plugins = [...plugins, PACKAGE_NAME];
  // Keep the file's own indentation and trailing newline; key order survives
  // JSON.parse and JSON.stringify unchanged.
  const indent = /^([ \t]+)\S/m.exec(text)?.[1] ?? 2;
  const newline = text.endsWith('\n') ? '\n' : '';
  fs.writeFileSync(configPath, `${JSON.stringify(root, null, indent)}${newline}`);
  return { kind: 'added', listPath };
}
