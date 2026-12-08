import { parseArgs } from 'node:util';
import type { Deps } from '../context.js';
import { planRelease, type Component, type ReleasePlan } from '../core/planRelease.js';
import { required } from './shared.js';

/** The plan as the lines that `plan` and `validate` print. */
export function describePlan(plan: ReleasePlan): string {
  const list = (title: string, components: Component[]) => [
    `${title} (${components.length}):`,
    ...components.map((c) => `  ${c.type} ${c.name}`),
  ];
  const { testLevel, tests } = plan.tests;
  return [
    `Release ${plan.fromSha.slice(0, 7)}..${plan.sha.slice(0, 7)}`,
    ...list('Changed', plan.changed),
    ...list('Deleted', plan.deleted),
    `Test level: ${testLevel}${tests.length > 0 ? ` (${tests.join(', ')})` : ''}`,
  ].join('\n');
}

/** `plan --from <ref> --to <ref>`: shows what a release would deploy and delete. Calls no org. */
export function runPlan(args: string[], deps: Deps): void {
  const { values } = parseArgs({ args, options: { from: { type: 'string' }, to: { type: 'string' } } });
  const plan = planRelease(deps, required(values.from, '--from'), required(values.to, '--to'));
  deps.log(describePlan(plan));
}
