import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { spawnExec, type Exec } from './sf/runSf.js';

/** The file access the release commands need. Tests keep the files in memory. */
export interface Files {
  /** Returns undefined when the file does not exist. */
  read(path: string): string | undefined;
  /** Creates parent folders and replaces the file in one step. */
  write(path: string, content: string): void;
  exists(path: string): boolean;
  /** Leaves an empty folder at `path`. */
  resetDir(path: string): void;
}

/** Everything a command touches outside its own arguments. */
export interface Deps {
  /** Root folder of the repository. */
  root: string;
  exec: Exec;
  files: Files;
  now: () => Date;
  log: (line: string) => void;
}

const diskFiles: Files = {
  read: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : undefined),
  write: (path, content) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(`${path}.tmp`, content);
    renameSync(`${path}.tmp`, path);
  },
  exists: (path) => existsSync(path),
  resetDir: (path) => {
    rmSync(path, { recursive: true, force: true });
    mkdirSync(path, { recursive: true });
  },
};

/**
 * The real dependencies, rooted at the repository that holds the current folder.
 *
 * @throws Error when the current folder is not in a git repository.
 */
export function createDeps(): Deps {
  const found = spawnExec('git', ['rev-parse', '--show-toplevel'], process.cwd());
  if (found.status !== 0) throw new Error('run this inside the git repository');
  return {
    root: found.stdout.trim(),
    exec: spawnExec,
    files: diskFiles,
    now: () => new Date(),
    log: (line) => console.log(line),
  };
}
