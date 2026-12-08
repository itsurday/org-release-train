import type { Deps } from './context.js';

/**
 * The full commit hash of a ref.
 *
 * @throws Error when the ref is not a commit. `--end-of-options` stops a ref from acting as a flag.
 */
export function resolveSha({ exec, root }: Deps, ref: string): string {
  const found = exec('git', ['rev-parse', '--verify', '--end-of-options', `${ref}^{commit}`], root);
  if (found.status !== 0) throw new Error(`unknown git ref: ${ref}`);
  return found.stdout.trim();
}

/** The release tag (`v...`) on a commit, or null. */
export function tagAt({ exec, root }: Deps, sha: string): string | null {
  const { stdout } = exec('git', ['tag', '--points-at', sha, '--list', 'v*'], root);
  return stdout.split('\n')[0]?.trim() || null;
}

/** A file as it is in a commit, or undefined when the commit does not have it. */
export function fileAt({ exec, root }: Deps, sha: string, path: string): string | undefined {
  const found = exec('git', ['show', `${sha}:${path}`], root);
  return found.status === 0 ? found.stdout : undefined;
}
