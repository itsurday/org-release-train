import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Deps } from '../context.js';
import { planRelease } from '../core/planRelease.js';
import { runDeploy } from '../sf/runSf.js';
import { describePlan } from './plan.js';
import { checkDeletions, ORG, recordStep, required } from './shared.js';

/**
 * `validate --target <alias> --from <ref> --to <ref> [--allow-destructive]`: validates the delta on
 * the org with tests and saves nothing there. The job ID in the ledger is what `promote` deploys.
 */
export function runValidate(args: string[], deps: Deps): void {
  const { values } = parseArgs({
    args,
    options: {
      target: { type: 'string' },
      from: { type: 'string' },
      to: { type: 'string' },
      'allow-destructive': { type: 'boolean', default: false },
    },
  });
  const target = required(values.target, '--target', ORG);
  const plan = planRelease(deps, required(values.from, '--from'), required(values.to, '--to'));
  deps.log(describePlan(plan));
  if (plan.changed.length + plan.deleted.length === 0) throw new Error('nothing to deploy');

  const ofType = (type: string) => plan.deleted.filter((c) => c.type === type).map((c) => c.name);
  const deletedFields = ofType('CustomField');
  const deletedObjects = ofType('CustomObject');
  checkDeletions(deps, { target, deletedFields, deletedObjects, allowDestructive: values['allow-destructive'] });

  const { testLevel, tests } = plan.tests;
  const command = [
    'project', 'deploy', 'validate',
    '--manifest', join('package', 'package.xml'),
    ...(plan.deleted.length > 0
      ? ['--post-destructive-changes', join('destructiveChanges', 'destructiveChanges.xml')]
      : []),
    '--test-level', testLevel,
    ...tests.flatMap((test) => ['--tests', test]),
    '--target-org', target,
    '--wait', '30',
  ];
  const entry = recordStep(
    deps,
    {
      step: 'validate',
      target,
      sha: plan.sha,
      fromSha: plan.fromSha,
      testLevel,
      changedCount: plan.changed.length,
      deletedCount: plan.deleted.length,
      deletedFields,
      deletedObjects,
    },
    () => ({ jobId: runDeploy(deps.exec, command, target, plan.outputDir).jobId, message: '' }),
  );
  deps.log(`Validation succeeded on ${target}: job ${entry.jobId}`);
}
