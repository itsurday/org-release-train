import { parseArgs } from 'node:util';
import type { Deps } from '../context.js';
import { flagProblems, type FlagRow } from '../core/flagCheck.js';
import { deployedSha, readLedger } from '../core/ledger.js';
import { testRunProblems } from '../core/parseTestRun.js';
import { resolveSha } from '../git.js';
import { runSf, SfError } from '../sf/runSf.js';
import { ledgerFile, NO_CHANGES, ORG, queryRecords, recordStep, required } from './shared.js';

const FLAG_QUERY =
  'SELECT DeveloperName, Enabled__c, Mode__c, Stale_Days__c, Max_Records__c ' +
  "FROM Feature_Flag__mdt WHERE DeveloperName = 'Stale_Sweeper'";

function apexProblems(deps: Deps, target: string): string[] {
  const command = ['apex', 'run', 'test', '--class-names', 'SmokeTests', '--wait', '10', '--target-org', target];
  try {
    return testRunProblems(runSf(deps.exec, command, deps.root));
  } catch (error) {
    // `sf` exits with an error when a test fails; the failures are still in its result.
    const result = error instanceof SfError ? (error.result as { summary?: unknown } | undefined) : undefined;
    if (!result?.summary) throw error;
    return testRunProblems(result);
  }
}

/** Runs one check; an `sf` error is a failure of that check, so that the other check still runs. */
function check(name: string, run: () => string[]): string[] {
  try {
    return run().map((problem) => `${name}: ${problem}`);
  } catch (error) {
    if (!(error instanceof SfError)) throw error;
    return [`${name}: ${error.describe()}`];
  }
}

/**
 * Checks an org after a deployment and records a `smoke` step for the commit `sha`.
 *
 * @throws SfError when a check fails; its message names each failing check.
 */
export function smoke(deps: Deps, target: string, sha: string): void {
  recordStep(deps, { step: 'smoke', target, sha, ...NO_CHANGES }, () => {
    const problems = [
      ...check('Apex tests', () => apexProblems(deps, target)),
      ...check('flag', () => flagProblems(queryRecords(deps, FLAG_QUERY, target)[0] as FlagRow | undefined)),
    ];
    if (problems.length > 0) throw new SfError(`smoke failed on ${target}`, { testFailures: problems });
    return { jobId: null, message: '' };
  });
  deps.log(`Smoke checks passed on ${target}`);
}

/**
 * `smoke --target <alias>`: runs `SmokeTests` and checks the deployed flag values. The step is
 * recorded for the commit that the ledger says is on the org, or `HEAD` when it says nothing.
 */
export function runSmoke(args: string[], deps: Deps): void {
  const { values } = parseArgs({ args, options: { target: { type: 'string' } } });
  const target = required(values.target, '--target', ORG);
  const deployed = deployedSha(readLedger(deps.files, ledgerFile(deps)), target);
  smoke(deps, target, deployed ?? resolveSha(deps, 'HEAD'));
}
