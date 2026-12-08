import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import { parseDeployResult, type DeployOutcome } from '../core/parseDeployResult.js';

/** What a child process returned. */
export interface ExecResult {
  status: number;
  stdout: string;
  stderr: string;
}

/** Runs `sf` or `git`. Tests replace it with recorded answers. */
export type Exec = (program: 'sf' | 'git', args: string[], cwd: string) => ExecResult;

/** A failed `sf` command, with the deployment details when there are any. */
export class SfError extends Error {
  readonly jobId: string | null;
  readonly componentErrors: string[];
  readonly testFailures: string[];
  /** The `result` that `sf` printed with the failure, when it printed one. */
  readonly result: unknown;

  constructor(message: string, details: Partial<DeployOutcome> & { result?: unknown } = {}) {
    super(message);
    this.name = 'SfError';
    this.jobId = details.jobId ?? null;
    this.componentErrors = details.componentErrors ?? [];
    this.testFailures = details.testFailures ?? [];
    this.result = details.result;
  }

  /** The message followed by each component error and test failure. */
  describe(): string {
    return [this.message.trim(), ...this.componentErrors, ...this.testFailures].join('\n');
  }
}

/**
 * On Windows `sf` is a .cmd file, which Node can only start through a shell. A shell would read the
 * arguments as code, so the CLI's JavaScript entry point is started with Node instead.
 */
function sfCommand(): [string, string[]] {
  if (process.platform !== 'win32') return ['sf', []];
  const candidates = [
    process.env.SF_CLI_RUN_JS,
    ...(process.env.PATH ?? '')
      .split(delimiter)
      .filter((dir) => dir && existsSync(join(dir, 'sf.cmd')))
      .map((dir) => join(dir, 'node_modules', '@salesforce', 'cli', 'bin', 'run.js')),
  ];
  const entry = candidates.find((path) => path && existsSync(path));
  if (!entry) throw new SfError('Salesforce CLI not found. Set SF_CLI_RUN_JS to its bin/run.js file.');
  return [process.execPath, ['--no-deprecation', entry]];
}

/** The real {@link Exec}. Arguments are passed as an array and never through a shell. */
export const spawnExec: Exec = (program, args, cwd) => {
  const [file, prefix] = program === 'sf' ? sfCommand() : ['git', []];
  const done = spawnSync(file, [...prefix, ...args], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (done.error) throw new SfError(`Cannot start ${program}: ${done.error.message}`);
  return { status: done.status ?? 1, stdout: done.stdout, stderr: done.stderr };
};

interface SfJson {
  status?: number;
  message?: string;
  result?: unknown;
  data?: { deployId?: string; jobId?: string };
}

/**
 * Runs `sf <args> --json` and returns `result`.
 *
 * @throws SfError when the command fails or does not print JSON.
 */
export function runSf(exec: Exec, args: string[], cwd: string): unknown {
  const { status, stdout, stderr } = exec('sf', [...args, '--json'], cwd);
  let json: SfJson;
  try {
    json = JSON.parse(stdout.slice(stdout.indexOf('{'))) as SfJson;
  } catch {
    throw new SfError(`sf ${args.slice(0, 3).join(' ')} failed: ${(stderr || stdout).trim()}`);
  }
  if (status === 0 && json.status === 0) return json.result;
  const details = parseDeployResult(json.result);
  throw new SfError(json.message ?? `sf ${args.slice(0, 3).join(' ')} failed`, {
    ...details,
    jobId: details.jobId ?? json.data?.deployId ?? json.data?.jobId ?? null,
    result: json.result,
  });
}

/**
 * Runs a deploy command (`validate` or `quick`) and returns its outcome. A failed validation answers
 * with only a job ID, so the component errors and test failures are read from `deploy report`.
 *
 * @throws SfError when the deployment did not succeed.
 */
export function runDeploy(exec: Exec, args: string[], target: string, cwd: string): DeployOutcome {
  let failure: SfError;
  try {
    const outcome = parseDeployResult(runSf(exec, args, cwd));
    if (outcome.success) return outcome;
    failure = new SfError(`Deployment status: ${outcome.status}`, outcome);
  } catch (error) {
    if (!(error instanceof SfError)) throw error;
    failure = error;
  }
  const { jobId, componentErrors, testFailures } = failure;
  if (!jobId || componentErrors.length > 0 || testFailures.length > 0) throw failure;

  let report: DeployOutcome;
  try {
    report = parseDeployResult(
      runSf(exec, ['project', 'deploy', 'report', '--job-id', jobId, '--target-org', target], cwd),
    );
  } catch {
    throw failure;
  }
  throw new SfError(failure.message, { ...report, jobId });
}
