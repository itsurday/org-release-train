import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Deps } from '../context.js';
import { deployedSha, readLedger } from '../core/ledger.js';
import { badDelta, manifestXml, planRecovery, type RecoveryPlan } from '../core/planRecovery.js';
import { planRelease, type Component } from '../core/planRelease.js';
import { addWorktree, fileAt, removeWorktree, resolveSha } from '../git.js';
import { runDeploy, SfError } from '../sf/runSf.js';
import { checkDeletions, ledgerFile, ORG, recordStep, required } from './shared.js';
import { smoke } from './smoke.js';

/** A tag name that is also safe as a folder name. */
const TAG = /^[A-Za-z0-9][\w.-]*$/;

function describe(plan: RecoveryPlan): string {
  const list = (title: string, components: Component[]) => [
    `${title} (${components.length}):`,
    ...components.map((c) => `  ${c.type} ${c.name}`),
  ];
  return [...list('Redeploy from the tag', plan.deploy), ...list('Delete', plan.destroy), ...plan.warnings].join('\n');
}

/**
 * `recover --target <alias> --to <tag> [--from <bad ref>] [--allow-destructive]`: rolls the org
 * forward to the last good tag (ADR 0003). The bad ref is by default what the ledger says is on the
 * org. Validates and quick-deploys from a worktree of the tag, then runs the smoke checks.
 */
export function runRecover(args: string[], deps: Deps): void {
  const { values } = parseArgs({
    args,
    options: {
      target: { type: 'string' },
      to: { type: 'string' },
      from: { type: 'string' },
      'allow-destructive': { type: 'boolean', default: false },
    },
  });
  const target = required(values.target, '--target', ORG);
  const tag = required(values.to, '--to', TAG);
  const goodSha = resolveSha(deps, `refs/tags/${tag}`);
  const badSha = values.from
    ? resolveSha(deps, values.from)
    : deployedSha(readLedger(deps.files, ledgerFile(deps)), target);
  if (!badSha) throw new Error(`the ledger has no release on ${target}; add --from <bad ref>`);
  if (badSha === goodSha) throw new Error(`nothing to recover: ${target} already has ${tag}`);

  const forward = planRelease(deps, goodSha, badSha);
  // The reverse delta tells which components are new, and its tests are those of what is redeployed.
  const reverse = planRelease(deps, badSha, goodSha);
  const plan = planRecovery(badDelta(forward, reverse));
  deps.log(describe(plan));
  if (plan.deploy.length + plan.destroy.length === 0) throw new Error('nothing to recover: the metadata is the same');

  const ofType = (type: string) => plan.destroy.filter((c) => c.type === type).map((c) => c.name);
  const deletedFields = ofType('CustomField');
  const deletedObjects = ofType('CustomObject');
  checkDeletions(deps, { target, deletedFields, deletedObjects, allowDestructive: values['allow-destructive'] });

  const project = JSON.parse(fileAt(deps, goodSha, 'sfdx-project.json') ?? '{}') as { sourceApiVersion?: string };
  const apiVersion = required(project.sourceApiVersion, `sourceApiVersion in ${tag}`);
  const { testLevel, tests } = reverse.tests;
  const tree = join(deps.root, '.release', `recover-${tag}`);

  const deploy = (): string => {
    const manifest = (name: string, components: Component[]) => {
      deps.files.write(join(tree, '.recovery', name), manifestXml(components, apiVersion));
      return join('.recovery', name);
    };
    const command = [
      'project', 'deploy', 'validate',
      '--manifest', manifest('package.xml', plan.deploy),
      ...(plan.destroy.length > 0
        ? ['--post-destructive-changes', manifest('destructiveChanges.xml', plan.destroy)]
        : []),
      '--test-level', testLevel,
      ...tests.flatMap((test) => ['--tests', test]),
      '--target-org', target,
      '--wait', '30',
    ];
    const validated = runDeploy(deps.exec, command, target, tree).jobId;
    if (!validated) throw new SfError('the validation returned no job ID');
    const quick = ['project', 'deploy', 'quick', '--job-id', validated, '--target-org', target, '--wait', '30'];
    const jobId = runDeploy(deps.exec, quick, target, tree).jobId;
    return jobId ?? validated;
  };

  const entry = recordStep(
    deps,
    {
      step: 'recover',
      target,
      sha: goodSha,
      fromSha: badSha,
      testLevel,
      changedCount: plan.deploy.length,
      deletedCount: plan.destroy.length,
      deletedFields,
      deletedObjects,
    },
    () => {
      addWorktree(deps, tree, goodSha);
      try {
        const jobId = deploy();
        try {
          smoke(deps, target, goodSha);
        } catch (error) {
          if (!(error instanceof SfError)) throw error;
          const { message, testFailures } = error;
          throw new SfError(`${tag} is deployed, but ${message}`, { jobId, testFailures });
        }
        return { jobId, message: [`restored ${tag}`, ...plan.warnings].join('; ') };
      } finally {
        removeWorktree(deps, tree);
      }
    },
  );
  deps.log(`Recovered ${target} to ${tag} in ${Math.round(entry.durationMs / 1000)}s`);
}
