import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runImpact } from '../src/commands/impact.js';
import { runPromote } from '../src/commands/promote.js';
import { runRecover } from '../src/commands/recover.js';
import { runReport } from '../src/commands/report.js';
import { runSmoke } from '../src/commands/smoke.js';
import { runValidate } from '../src/commands/validate.js';
import { LEDGER_PATH, readLedger } from '../src/core/ledger.js';
import { BASE_SHA, fail, fakeDeps, fixture, HEAD_SHA, ok, ROOT, type FakeOptions } from './fakes.js';

const smokeOk = () => ({
  'apex run test': ok(fixture('smoke-pass.json')),
  'data query --query': ok(fixture('flag-query.json')),
});
const badFlag = () => ok(fixture('flag-query.json').replace('"Stale_Days__c": 90', '"Stale_Days__c": 10'));
const setup = (options: FakeOptions = { sf: smokeOk() }) => {
  const fake = fakeDeps(options);
  const ledger = () => readLedger(fake.files, join(ROOT, LEDGER_PATH));
  const commands = () => fake.calls.map((c) => c.args.slice(0, 3).join(' '));
  return { ...fake, ledger, commands };
};

describe('smoke', () => {
  const SMOKE = ['--target', 'rt-uat'];

  it('runs the Apex smoke tests and the flag query, and records success', () => {
    const { deps, ledger, calls } = setup();
    runSmoke(SMOKE, deps);
    expect(calls[0]?.args).toEqual([
      'apex', 'run', 'test', '--class-names', 'SmokeTests', '--wait', '10', '--target-org', 'rt-uat', '--json',
    ]);
    expect(calls[1]?.args.join(' ')).toContain("FROM Feature_Flag__mdt WHERE DeveloperName = 'Stale_Sweeper'");
    expect(ledger()).toMatchObject([{ step: 'smoke', result: 'SUCCEEDED', sha: HEAD_SHA, target: 'rt-uat' }]);
  });

  it('fails with the failing Apex test in the ledger message, and still checks the flag', () => {
    const { deps, ledger, commands } = setup({
      sf: { ...smokeOk(), 'apex run test': { status: 100, stdout: fixture('smoke-fail.json'), stderr: '' } },
    });
    expect(() => runSmoke(SMOKE, deps)).toThrow('smoke failed on rt-uat');
    expect(commands()).toHaveLength(2);
    expect(ledger()).toMatchObject([{ step: 'smoke', result: 'FAILED' }]);
    expect(ledger()[0]?.message).toContain('SmokeTests.staleSweeperFlagExistsAndIsEnabled');
    expect(ledger()[0]?.message).toContain('Enabled__c is not true');
  });

  it('fails on a bad flag value', () => {
    const { deps, ledger } = setup({ sf: { ...smokeOk(), 'data query --query': badFlag() } });
    expect(() => runSmoke(SMOKE, deps)).toThrow('smoke failed');
    expect(ledger()[0]?.message).toContain('Stale_Days__c is 10, expected 30 to 365');
  });

  it.each([
    ['no result at all', ok('{"status":0,"result":{}}'), 'gave no result'],
    ['no tests', ok('{"status":0,"result":{"summary":{"outcome":"Passed","testsRan":0},"tests":[]}}'), 'no tests ran'],
    ['an sf error', fail('{"status":1,"message":"no such class"}'), 'no such class'],
  ])('fails when the test run gives %s', (_name, answer, message) => {
    const { deps, ledger } = setup({ sf: { ...smokeOk(), 'apex run test': answer } });
    expect(() => runSmoke(SMOKE, deps)).toThrow('smoke failed');
    expect(ledger()[0]?.message).toContain(message);
  });
});

describe('recover', () => {
  const RECOVER = ['--target', 'rt-uat', '--to', 'v1.0.0'];
  const manifest = (type: string, name: string) =>
    `<Package><types><members>${name}</members><name>${type}</name></types></Package>`;
  const FLAG = manifest('CustomMetadata', 'Feature_Flag.Stale_Sweeper');

  /** Promotes HEAD, so that the ledger knows what is on the org. */
  const released = (options: FakeOptions) => {
    const fake = setup(options);
    runValidate(['--target', 'rt-uat', '--from', 'base', '--to', 'HEAD'], fake.deps);
    runPromote(['--target', 'rt-uat'], fake.deps);
    fake.calls.length = 0;
    return fake;
  };

  it('validates, quick-deploys and smoke-tests the tag from a worktree, then removes it', () => {
    const { deps, ledger, commands, calls, git } = released({ sf: smokeOk(), changed: FLAG });
    runRecover(RECOVER, deps);
    expect(commands()).toEqual([
      'sgd source delta', 'sgd source delta', 'project deploy validate', 'project deploy quick',
      'apex run test', 'data query --query',
    ]);
    const tree = join(ROOT, '.release', 'recover-v1.0.0');
    expect(calls[2]?.cwd).toBe(tree);
    expect(git).toContainEqual(['worktree', 'add', '--detach', tree, BASE_SHA]);
    expect(git.findLast((a) => a[0] === 'worktree')).toEqual(['worktree', 'remove', '--force', tree]);
    expect(ledger().slice(2)).toMatchObject([
      { step: 'smoke', result: 'SUCCEEDED', sha: BASE_SHA },
      { step: 'recover', result: 'SUCCEEDED', sha: BASE_SHA, fromSha: HEAD_SHA, jobId: '<QUICK_JOB_ID>' },
    ]);
  });

  it('deletes what the bad release added', () => {
    const { deps, files, calls } = released({
      sf: smokeOk(),
      changed: (from) => (from === BASE_SHA ? manifest('ApexClass', 'Added') : '<Package/>'),
      deleted: (from) => (from === HEAD_SHA ? manifest('ApexClass', 'Added') : '<Package/>'),
    });
    runRecover(RECOVER, deps);
    const dir = join(ROOT, '.release', 'recover-v1.0.0', '.recovery');
    expect(files.read(join(dir, 'destructiveChanges.xml'))).toContain('<members>Added</members>');
    expect(files.read(join(dir, 'package.xml'))).not.toContain('Added');
    expect(calls.find((c) => c.args[2] === 'validate')?.args).toContain('--post-destructive-changes');
  });

  it('warns that a restored component comes back without data', () => {
    const field = manifest('CustomField', 'Opportunity.Old__c');
    const { deps, output } = setup({
      sf: smokeOk(),
      changed: (from) => (from === HEAD_SHA ? field : FLAG),
      deleted: (from) => (from === BASE_SHA ? field : '<Package/>'),
    });
    runRecover([...RECOVER, '--from', 'HEAD'], deps);
    expect(output.join('\n')).toContain('metadata restored, data NOT restored (see ADR 0003)');
  });

  it('applies the deletion gate to a field that the bad release added', () => {
    const field = manifest('CustomField', 'Opportunity.New__c');
    const { deps, commands } = released({
      sf: smokeOk(),
      changed: FLAG,
      deleted: (from) => (from === HEAD_SHA ? field : '<Package/>'),
    });
    expect(() => runRecover(RECOVER, deps)).toThrow('--allow-destructive');
    expect(commands()).not.toContain('project deploy validate');
  });

  it('records a failure and removes the worktree when smoke fails after the deploy', () => {
    const { deps, ledger, git } = released({ sf: { ...smokeOk(), 'data query --query': badFlag() }, changed: FLAG });
    expect(() => runRecover(RECOVER, deps)).toThrow('deployed, but smoke failed');
    expect(ledger().at(-1)).toMatchObject({ step: 'recover', result: 'FAILED', jobId: '<QUICK_JOB_ID>' });
    expect(git.findLast((a) => a[0] === 'worktree')?.slice(0, 2)).toEqual(['worktree', 'remove']);
  });

  it('needs to know the bad commit', () => {
    const { deps } = setup();
    expect(() => runRecover(RECOVER, deps)).toThrow('--from');
  });

  it('refuses when the org already has the tag', () => {
    const { deps } = setup();
    expect(() => runRecover([...RECOVER, '--from', 'base'], deps)).toThrow('nothing to recover');
  });

  it('rejects a tag name that is a path', () => {
    expect(() => runRecover(['--target', 'rt-uat', '--to', '../x'], setup().deps)).toThrow('--to');
  });
});

describe('impact', () => {
  const IMPACT = ['--target', 'rt-uat', '--threshold', '90', '--label', 'uat-check'];
  const DOC = join(ROOT, 'docs', 'impact.md');
  const TABLE = '| Label | Timestamp | Threshold | Open stale count | Open stale amount | Total open |\n|---|---|---|---|---|---|\n';

  it('appends one row using the stale rule of the batch', () => {
    const { deps, files, calls } = setup({ sf: { 'data query --query': ok(fixture('impact-query.json')) } });
    files.write(DOC, TABLE);
    runImpact(IMPACT, deps);
    expect(calls[0]?.args.join(' ')).toContain(
      'WHERE IsClosed = false AND CloseDate < TODAY AND Last_Customer_Touch__c < N_DAYS_AGO:90',
    );
    expect(files.read(DOC)).toBe(`${TABLE}| uat-check | 2026-12-07T12:00:00.000Z | 90 | 602 | 18495461 | 602 |\n`);
  });

  it.each([
    ['--threshold', '90 OR Id != null'],
    ['--threshold', '0'],
    ['--label', 'a | b'],
  ])('rejects %s %s', (flag, value) => {
    const args = [...IMPACT];
    args[args.indexOf(flag) + 1] = value;
    const { deps, calls } = setup();
    expect(() => runImpact(args, deps)).toThrow(flag);
    expect(calls).toEqual([]);
  });
});

describe('report', () => {
  it('reads the ledger that --ledger names', () => {
    const { deps, files, output } = setup();
    files.write(resolve('sample.json'), fixture('ledger-sample.json'));
    runReport(['--ledger', 'sample.json'], deps);
    expect(output.join('\n')).toContain('Change-failure rate: 33%');
  });

  it('reads the repository ledger by default, and refuses a missing file', () => {
    const { deps, output } = setup();
    runReport([], deps);
    expect(output).toEqual(['No promoted releases in the ledger.']);
    expect(() => runReport(['--ledger', 'none.json'], deps)).toThrow('no ledger');
  });
});
