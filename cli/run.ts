// Argument dispatch for the `react-native-webrtc-kaleidoscope` bin. One command
// today (`init`); node:util's parseArgs keeps it free of runtime dependencies.

import { parseArgs } from 'node:util';
import { type InitIo, init } from './init';

const USAGE = `Usage: npx react-native-webrtc-kaleidoscope <command>

Commands:
  init        Write kaleidoscope.preset-book.ts, pre-populated with the shipped
              presets, into the current project and add the config plugin to
              app.json. Never overwrites an existing book; for app.config.ts or
              app.config.js it prints the plugin entry instead of editing code.

Options:
  -h, --help  Show this help.`;

/** The process surface the CLI touches: its working directory and its output. */
export type CliIo = InitIo & { readonly cwd: string };

const parse = (argv: readonly string[]) =>
  parseArgs({
    args: [...argv],
    options: { help: { type: 'boolean', short: 'h' } },
    allowPositionals: true,
  });

/** Run the CLI against `argv` (without node and the script path); returns the exit code. */
export function run(argv: readonly string[], io: CliIo): number {
  let parsed: ReturnType<typeof parse>;
  try {
    // Strict mode throws on an unknown option.
    parsed = parse(argv);
  } catch (error) {
    io.err(`${(error as Error).message}\n\n${USAGE}`);
    return 1;
  }
  if (parsed.values.help) {
    io.out(USAGE);
    return 0;
  }
  const [command, ...extra] = parsed.positionals;
  if (command === 'init' && extra.length === 0) return init(io.cwd, io);
  io.err(command === undefined ? USAGE : `Unknown arguments: ${argv.join(' ')}\n\n${USAGE}`);
  return 1;
}
