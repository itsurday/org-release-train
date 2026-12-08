import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Deps, Files } from '../src/context.js';
import type { ExecResult } from '../src/sf/runSf.js';

export const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

export const ok = (stdout = ''): ExecResult => ({ status: 0, stdout, stderr: '' });
export const fail = (stdout = '', stderr = ''): ExecResult => ({ status: 1, stdout, stderr });

export const ROOT = 'repo';
export const HEAD_SHA = 'b'.repeat(40);
export const BASE_SHA = 'a'.repeat(40);
const EMPTY_MANIFEST = '<Package xmlns="http://soap.sforce.com/2006/04/metadata"><version>68.0</version></Package>';

export function memoryFiles(): Files & { store: Map<string, string> } {
  const store = new Map<string, string>();
  return {
    store,
    read: (path) => store.get(path),
    write: (path, content) => void store.set(path, content),
    exists: (path) => store.has(path),
    resetDir: (path) => {
      for (const key of store.keys()) if (key.startsWith(path)) store.delete(key);
    },
  };
}

type Manifest = string | ((from: string) => string);

export interface FakeOptions {
  /** package.xml that the fake delta plugin writes, or a function of the `--from` commit. */
  changed?: Manifest;
  /** destructiveChanges.xml that the fake delta plugin writes, or a function of the `--from` commit. */
  deleted?: Manifest;
  /** Answers by command, for example `project deploy validate`. */
  sf?: Record<string, ExecResult>;
  head?: string;
}

/** Fake git, sf and file system. `calls` holds every sf command line, `git` every git command. */
export function fakeDeps(options: FakeOptions = {}) {
  const files = memoryFiles();
  const calls: { args: string[]; cwd: string }[] = [];
  const output: string[] = [];
  const git: string[][] = [];
  const state = { head: options.head ?? HEAD_SHA };
  const deps: Deps = {
    root: ROOT,
    files,
    log: (line) => void output.push(line),
    now: () => new Date('2026-12-07T12:00:00.000Z'),
    exec: (program, args, cwd) => {
      if (program === 'git') {
        git.push(args);
        if (args[0] === 'rev-parse') {
          const ref = (args.at(-1) ?? '').replace('^{commit}', '');
          // As in git, a full commit hash is its own answer.
          if (/^[0-9a-f]{40}$/.test(ref)) return ok(`${ref}\n`);
          return ok(`${/^(base|refs[/]tags[/])/.test(ref) ? BASE_SHA : state.head}\n`);
        }
        if (args[0] === 'worktree') return ok();
        if (args[0] === 'log') return ok('2026-12-07T10:00:00+00:00\n');
        if (args[0] === 'tag') return ok('');
        if (args[1]?.endsWith('sfdx-project.json')) return ok('{"sourceApiVersion":"68.0"}');
        if (args[1]?.endsWith('test-map.json')) return ok('{}');
        return fail();
      }
      calls.push({ args, cwd });
      const command = args.slice(0, 3).join(' ');
      if (command === 'sgd source delta') {
        const out = args[args.indexOf('--output-dir') + 1] ?? '';
        const from = args[args.indexOf('--from') + 1] ?? '';
        const xml = (manifest: Manifest) => (typeof manifest === 'string' ? manifest : manifest(from));
        files.write(join(out, 'package', 'package.xml'), xml(options.changed ?? fixture('delta-package.xml')));
        files.write(join(out, 'destructiveChanges', 'destructiveChanges.xml'), xml(options.deleted ?? EMPTY_MANIFEST));
        return ok('{"status":0,"result":{}}');
      }
      if (command === 'data export bulk') {
        files.write(args[args.indexOf('--output-file') + 1] ?? '', '"Id"\n');
        return options.sf?.[command] ?? ok(fixture('export-bulk.json'));
      }
      const answer = options.sf?.[command];
      if (answer) return answer;
      if (command === 'project deploy validate') return ok(fixture('spike-validate.json'));
      if (command === 'project deploy quick') return ok(fixture('spike-quick.json'));
      throw new Error(`unexpected sf command: ${command}`);
    },
  };
  return { deps, files, calls, output, state, git };
}
