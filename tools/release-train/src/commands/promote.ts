import { parseArgs } from 'node:util';
import type { Deps } from '../context.js';
import { findValidation } from '../core/gates.js';
import { readLedger } from '../core/ledger.js';
import { resolveSha } from '../git.js';
import { runDeploy } from '../sf/runSf.js';
import { checkDeletions, ledgerFile, ORG, recordStep, required } from './shared.js';

/**
 * `promote --target <alias> [--to <ref>] [--allow-destructive]`: quick-deploys the validated job of
 * the commit (default `HEAD`). Refuses when the ledger has no successful validation of that commit on
 * that org.
 */
export function runPromote(args: string[], deps: Deps): void {
  const { values } = parseArgs({
    args,
    options: {
      target: { type: 'string' },
      to: { type: 'string', default: 'HEAD' },
      'allow-destructive': { type: 'boolean', default: false },
    },
  });
  const target = required(values.target, '--target', ORG);
  const sha = resolveSha(deps, values.to);
  const validation = findValidation(readLedger(deps.files, ledgerFile(deps)), sha, target);
  if (!validation) throw new Error(`no successful validation for ${sha} on ${target}`);
  const { fromSha, testLevel, changedCount, deletedCount, deletedFields, deletedObjects, jobId } = validation;
  checkDeletions(deps, { target, deletedFields, deletedObjects, allowDestructive: values['allow-destructive'] });

  const command = ['project', 'deploy', 'quick', '--job-id', jobId, '--target-org', target, '--wait', '30'];
  const entry = recordStep(
    deps,
    { step: 'promote', target, sha, fromSha, testLevel, changedCount, deletedCount, deletedFields, deletedObjects },
    () => ({
      jobId: runDeploy(deps.exec, command, target, deps.root).jobId,
      message: `quick deploy of validation ${jobId}`,
    }),
  );
  deps.log(`Promoted ${sha.slice(0, 7)} to ${target}: job ${entry.jobId}`);
}
