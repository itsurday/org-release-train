import { describe, expect, it } from 'vitest';
import { runDeploy, runSf, SfError, type Exec, type ExecResult } from '../src/sf/runSf.js';
import { fail, fixture, ok } from './fakes.js';

const answers = (...queue: ExecResult[]) => {
  const calls: string[][] = [];
  const exec: Exec = (_program, args) => {
    calls.push(args);
    const next = queue.shift();
    if (!next) throw new Error('no answer left');
    return next;
  };
  return { exec, calls };
};

const caught = (run: () => unknown): SfError => {
  try {
    run();
  } catch (error) {
    if (error instanceof SfError) return error;
    throw error;
  }
  throw new Error('expected an SfError');
};

const deploy = (exec: Exec) => runDeploy(exec, ['project', 'deploy', 'validate'], 'rt-uat', 'dir');

describe('runSf', () => {
  it('adds --json and returns the result, ignoring text before the JSON', () => {
    const { exec, calls } = answers(ok(`Warning: update available\n${fixture('export-bulk.json')}`));
    expect(runSf(exec, ['data', 'export', 'bulk'], 'dir')).toMatchObject({ totalSize: 2000 });
    expect(calls[0]).toEqual(['data', 'export', 'bulk', '--json']);
  });

  it('reports output that is not JSON', () => {
    const { exec } = answers(fail('', 'sf: command failed'));
    expect(caught(() => runSf(exec, ['x'], 'dir')).message).toContain('sf: command failed');
  });
});

describe('runDeploy', () => {
  it('returns the job ID of a successful deployment', () => {
    const { exec } = answers(ok(fixture('spike-validate.json')));
    expect(deploy(exec).jobId).toBe('<VALIDATE_JOB_ID>');
  });

  it('reads the component errors of a failed validation from the deploy report', () => {
    const { exec, calls } = answers(
      fail(fixture('validate-failed-compile.json')),
      ok(fixture('report-failed-compile.json')),
    );
    const error = caught(() => deploy(exec));
    expect(error.jobId).toBe('<VALIDATE_JOB_ID>');
    expect(error.componentErrors).toEqual(['ApexClass FxBroken line 1: Variable does not exist: missing']);
    expect(calls[1]?.slice(0, 5)).toEqual(['project', 'deploy', 'report', '--job-id', '<VALIDATE_JOB_ID>']);
  });

  it('reads test failures', () => {
    const { exec } = answers(
      fail(fixture('validate-failed-test.json')),
      ok(fixture('report-failed-test.json')),
    );
    expect(caught(() => deploy(exec)).testFailures).toEqual([
      'FxFailTest.fails: System.AssertException: Assertion Failed: deliberate: Expected: 1, Actual: 2',
    ]);
  });

  it('keeps the first error when the report also fails', () => {
    const { exec } = answers(fail(fixture('validate-failed-compile.json')), fail('', 'offline'));
    const error = caught(() => deploy(exec));
    expect(error.message).toContain('Variable does not exist');
    expect(error.jobId).toBe('<VALIDATE_JOB_ID>');
  });

  it('treats a deployment that did not succeed as a failure, even with exit code 0', () => {
    const { exec } = answers(ok(fixture('report-failed-compile.json')));
    expect(caught(() => deploy(exec)).componentErrors).toHaveLength(1);
  });
});
