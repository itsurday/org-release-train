import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { runExport } from '../src/commands/export.js';
import { runPlan } from '../src/commands/plan.js';
import { runPromote } from '../src/commands/promote.js';
import { runValidate } from '../src/commands/validate.js';
import { LEDGER_PATH, readLedger } from '../src/core/ledger.js';
import { fail, fakeDeps, fixture, HEAD_SHA, ok, ROOT, type FakeOptions } from './fakes.js';

const VALIDATE = ['--target', 'rt-uat', '--from', 'base', '--to', 'HEAD'];
const PROMOTE = ['--target', 'rt-uat'];
const FIELD = 'Opportunity.Legacy_Stale_Check__c';
const EXPORT = ['--target', 'rt-uat', '--object', 'Opportunity', '--field', 'Legacy_Stale_Check__c'];
const fieldDelete = `<Package><types><members>${FIELD}</members><name>CustomField</name></types></Package>`;

const setup = (options: FakeOptions = {}) => {
  const fake = fakeDeps(options);
  const ledger = () => readLedger(fake.files, join(ROOT, LEDGER_PATH));
  const deploys = () => fake.calls.filter((c) => c.args[0] === 'project').map((c) => c.args[2]);
  return { ...fake, ledger, deploys };
};

describe('plan', () => {
  it('prints changed and deleted components and the test level', () => {
    const { deps, output } = setup({ deleted: fieldDelete });
    runPlan(['--from', 'base', '--to', 'HEAD'], deps);
    const text = output.join('\n');
    expect(text).toContain('ApexClass StaleSweepBatch');
    expect(text).toContain(`CustomField ${FIELD}`);
    expect(text).toContain('RunLocalTests');
  });

  it('requires both refs', () => {
    expect(() => runPlan(['--from', 'base'], setup().deps)).toThrow('--to');
  });
});

describe('validate', () => {
  it('records the job ID and runs sf inside the delta folder', () => {
    const { deps, ledger, calls } = setup();
    runValidate(VALIDATE, deps);
    expect(ledger()).toMatchObject([
      { step: 'validate', result: 'SUCCEEDED', jobId: '<VALIDATE_JOB_ID>', sha: HEAD_SHA, target: 'rt-uat' },
    ]);
    const call = calls.find((c) => c.args[2] === 'validate');
    expect(call?.cwd).toBe(join(ROOT, '.release', HEAD_SHA));
    expect(call?.args).not.toContain('--post-destructive-changes');
  });

  it('records a failed deployment with its component errors', () => {
    const { deps, ledger } = setup({
      sf: {
        'project deploy validate': fail(fixture('validate-failed-compile.json')),
        'project deploy report': ok(fixture('report-failed-compile.json')),
      },
    });
    expect(() => runValidate(VALIDATE, deps)).toThrow('Variable does not exist');
    expect(ledger()).toMatchObject([{ step: 'validate', result: 'FAILED', jobId: '<VALIDATE_JOB_ID>' }]);
    expect(ledger()[0]?.message).toContain('ApexClass FxBroken line 1: Variable does not exist: missing');
  });

  it('refuses an empty delta', () => {
    const { deps, deploys } = setup({ changed: '<Package/>' });
    expect(() => runValidate(VALIDATE, deps)).toThrow('nothing to deploy');
    expect(deploys()).toEqual([]);
  });

  it('rejects a target that could be read as a flag', () => {
    expect(() => runValidate(['--target=--help', '--from', 'base', '--to', 'HEAD'], setup().deps)).toThrow(
      'target',
    );
  });
});

describe('promote', () => {
  it('quick-deploys the validated job', () => {
    const { deps, ledger, calls } = setup();
    runValidate(VALIDATE, deps);
    runPromote(PROMOTE, deps);
    expect(calls.at(-1)?.args).toEqual(expect.arrayContaining(['quick', '--job-id', '<VALIDATE_JOB_ID>']));
    expect(ledger()[1]).toMatchObject({ step: 'promote', result: 'SUCCEEDED', jobId: '<QUICK_JOB_ID>' });
  });

  it('refuses without a validation', () => {
    const { deps, deploys } = setup();
    expect(() => runPromote(PROMOTE, deps)).toThrow(`no successful validation for ${HEAD_SHA} on rt-uat`);
    expect(deploys()).toEqual([]);
  });

  it('refuses when the validation was for another commit', () => {
    const { deps, deploys, state } = setup();
    runValidate(VALIDATE, deps);
    state.head = 'c'.repeat(40);
    expect(() => runPromote(PROMOTE, deps)).toThrow('no successful validation');
    expect(deploys()).toEqual(['validate']);
  });

  it('refuses when the validation was for another org', () => {
    const { deps } = setup();
    runValidate(VALIDATE, deps);
    expect(() => runPromote(['--target', 'other-org'], deps)).toThrow('no successful validation');
  });

  it('refuses when the newest validation of the commit failed', () => {
    const options: FakeOptions = { sf: {} };
    const { deps } = setup(options);
    runValidate(VALIDATE, deps);
    options.sf = {
      'project deploy validate': fail(fixture('validate-failed-test.json')),
      'project deploy report': ok(fixture('report-failed-test.json')),
    };
    expect(() => runValidate(VALIDATE, deps)).toThrow();
    expect(() => runPromote(PROMOTE, deps)).toThrow('no successful validation');
  });
});

describe('deletion gate', () => {
  it('refuses a field delete without --allow-destructive', () => {
    const { deps, deploys } = setup({ deleted: fieldDelete });
    runExport(EXPORT, deps);
    expect(() => runValidate(VALIDATE, deps)).toThrow('--allow-destructive');
    expect(deploys()).toEqual([]);
  });

  it('refuses a field delete without an export, even with --allow-destructive', () => {
    const { deps, deploys } = setup({ deleted: fieldDelete });
    expect(() => runValidate([...VALIDATE, '--allow-destructive'], deps)).toThrow('export');
    expect(deploys()).toEqual([]);
  });

  it('refuses when the export came from another org', () => {
    const { deps } = setup({ deleted: fieldDelete });
    runExport(['--target', 'other-org', ...EXPORT.slice(2)], deps);
    expect(() => runValidate([...VALIDATE, '--allow-destructive'], deps)).toThrow('export');
  });

  it('sends the deletions after the deploy once the field is exported, and gates promote too', () => {
    const { deps, calls, ledger, files } = setup({ deleted: fieldDelete });
    runExport(EXPORT, deps);
    runValidate([...VALIDATE, '--allow-destructive'], deps);
    expect(calls.at(-1)?.args).toContain('--post-destructive-changes');
    expect(() => runPromote(PROMOTE, deps)).toThrow('--allow-destructive');
    runPromote([...PROMOTE, '--allow-destructive'], deps);
    expect(ledger().map((e) => e.step)).toEqual(['export', 'validate', 'promote']);
    files.store.delete(join(ROOT, 'releases', 'exports', `${FIELD}.csv`));
    expect(() => runPromote([...PROMOTE, '--allow-destructive'], deps)).toThrow('export');
  });

  it('refuses an object delete without --allow-destructive', () => {
    const deleted = '<Package><types><members>Old__c</members><name>CustomObject</name></types></Package>';
    expect(() => runValidate(VALIDATE, setup({ deleted }).deps)).toThrow('Old__c');
  });
});

describe('export', () => {
  it('queries Id and the field into releases/exports', () => {
    const { deps, calls, ledger } = setup();
    runExport(EXPORT, deps);
    expect(calls[0]?.args).toEqual(
      expect.arrayContaining(['--query', 'SELECT Id, Legacy_Stale_Check__c FROM Opportunity']),
    );
    expect(ledger()).toMatchObject([{ step: 'export', result: 'SUCCEEDED', exportedField: FIELD }]);
  });

  it('records a failed export, which does not satisfy the gate', () => {
    const { deps, ledger } = setup({
      deleted: fieldDelete,
      sf: { 'data export bulk': fail('{"status":1,"name":"Error","message":"INVALID_FIELD"}') },
    });
    expect(() => runExport(EXPORT, deps)).toThrow('INVALID_FIELD');
    expect(ledger()).toMatchObject([{ step: 'export', result: 'FAILED' }]);
    expect(() => runValidate([...VALIDATE, '--allow-destructive'], deps)).toThrow('export');
  });

  it.each([
    ['--object', 'Opportunity WHERE Id != null'],
    ['--field', '../../secrets'],
  ])('rejects an unsafe %s', (flag, value) => {
    const args = [...EXPORT];
    args[args.indexOf(flag) + 1] = value;
    const { deps, calls } = setup();
    expect(() => runExport(args, deps)).toThrow(flag);
    expect(calls).toEqual([]);
  });
});
