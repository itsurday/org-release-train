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

/**
 * Checks a commit out into its own folder, replacing what an interrupted run left there.
 *
 * @throws Error when git cannot add the worktree.
 */
export function addWorktree(deps: Deps, path: string, sha: string): void {
  const { exec, root, files } = deps;
  exec('git', ['worktree', 'remove', '--force', path], root);
  files.resetDir(path);
  exec('git', ['worktree', 'prune'], root);
  const added = exec('git', ['worktree', 'add', '--detach', path, sha], root);
  if (added.status !== 0) throw new Error(`git worktree add failed: ${added.stderr.trim()}`);
}

/** Removes a worktree. A failure is only reported, so that it cannot hide the result of the step. */
export function removeWorktree({ exec, root, log }: Deps, path: string): void {
  const removed = exec('git', ['worktree', 'remove', '--force', path], root);
  if (removed.status !== 0) log(`warning: could not remove the worktree ${path}: ${removed.stderr.trim()}`);
}

/** When a commit was made, or undefined when this repository does not have it. */
export function commitTime({ exec, root }: Deps, sha: string): Date | undefined {
  const found = exec('git', ['log', '-1', '--format=%cI', '--end-of-options', sha, '--'], root);
  return found.status === 0 ? new Date(found.stdout.trim()) : undefined;
}
