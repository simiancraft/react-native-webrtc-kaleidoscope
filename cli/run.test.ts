import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PRESET_BOOK_FILENAME } from './init';
import { run } from './run';

let cwd: string;
let out: string[];
let err: string[];
const cli = (...argv: string[]) =>
  run(argv, { cwd, out: (line) => out.push(line), err: (line) => err.push(line) });

beforeEach(() => {
  cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'kaleidoscope-cli-'));
  fs.writeFileSync(path.join(cwd, 'package.json'), '{}');
  out = [];
  err = [];
});

afterEach(() => fs.rmSync(cwd, { recursive: true, force: true }));

describe('run', () => {
  test('init scaffolds the working directory', () => {
    expect(cli('init')).toBe(0);
    expect(fs.existsSync(path.join(cwd, PRESET_BOOK_FILENAME))).toBe(true);
  });

  test.each(['--help', '-h', 'init --help'])('%s prints usage and succeeds', (args) => {
    expect(cli(...args.split(' '))).toBe(0);
    expect(out.join('\n')).toContain('Usage: npx react-native-webrtc-kaleidoscope <command>');
    expect(fs.existsSync(path.join(cwd, PRESET_BOOK_FILENAME))).toBe(false);
  });

  test('no command prints usage and fails', () => {
    expect(cli()).toBe(1);
    expect(err.join('\n')).toStartWith('Usage:');
  });

  test.each(['make', 'init extra'])('%s is rejected without touching the project', (args) => {
    expect(cli(...args.split(' '))).toBe(1);
    expect(err.join('\n')).toStartWith(`Unknown arguments: ${args}`);
    expect(fs.existsSync(path.join(cwd, PRESET_BOOK_FILENAME))).toBe(false);
  });

  test('an unknown option is rejected', () => {
    expect(cli('init', '--force')).toBe(1);
    expect(err.join('\n')).toContain('--force');
    expect(fs.existsSync(path.join(cwd, PRESET_BOOK_FILENAME))).toBe(false);
  });
});
