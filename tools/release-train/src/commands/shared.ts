import { join } from 'node:path';
import type { Deps } from '../context.js';
import { deletionProblem, exportPath, type DeletionRequest } from '../core/gates.js';
import { appendEntry, LEDGER_PATH, readLedger, type LedgerEntry, type NewEntry } from '../core/ledger.js';
import { tagAt } from '../git.js';
import { runSf, SfError } from '../sf/runSf.js';

/**
 * The value of a required option.
 *
 * @throws Error when it is missing, or does not match `pattern`.
 */
export function required(value: string | undefined, flag: string, pattern?: RegExp): string {
  if (!value) throw new Error(`${flag} is required`);
  if (pattern && !pattern.test(value)) throw new Error(`${flag} has characters that are not allowed: ${value}`);
  return value;
}

/** An org alias or username. It cannot start with `-`, so it cannot act as a flag. */
export const ORG = /^[A-Za-z0-9][\w.@+-]*$/;

export const ledgerFile = (deps: Deps): string => join(deps.root, LEDGER_PATH);

/** Throws when the deletion gate refuses. Runs before anything reaches the org. */
export function checkDeletions(deps: Deps, request: Omit<DeletionRequest, 'entries' | 'hasExport'>): void {
  const problem = deletionProblem({
    ...request,
    entries: readLedger(deps.files, ledgerFile(deps)),
    hasExport: (field) => deps.files.exists(join(deps.root, exportPath(field))),
  });
  if (problem) throw new Error(problem);
}

/** The ledger fields of a step that deploys and deletes nothing. */
export const NO_CHANGES = {
  fromSha: null,
  testLevel: null,
  changedCount: 0,
  deletedCount: 0,
  deletedFields: [],
  deletedObjects: [],
};

/** The records of a SOQL query on an org. */
export function queryRecords(deps: Deps, soql: string, target: string): unknown[] {
  const result = runSf(deps.exec, ['data', 'query', '--query', soql, '--target-org', target], deps.root);
  return (result as { records?: unknown[] } | undefined)?.records ?? [];
}

type StepFields = Omit<NewEntry, 'tag' | 'startedAt' | 'endedAt' | 'result' | 'jobId' | 'message'>;

/** Runs one step and writes it to the ledger, whether it succeeds or fails. */
export function recordStep(
  deps: Deps,
  fields: StepFields,
  run: () => { jobId: string | null; message: string },
): LedgerEntry {
  const startedAt = deps.now().toISOString();
  const append = (outcome: Pick<NewEntry, 'result' | 'jobId' | 'message'>) =>
    appendEntry(deps.files, ledgerFile(deps), {
      ...fields,
      ...outcome,
      tag: tagAt(deps, fields.sha),
      startedAt,
      endedAt: deps.now().toISOString(),
    });

  // A damaged ledger must stop the step before it changes an org.
  readLedger(deps.files, ledgerFile(deps));
  let done: ReturnType<typeof run>;
  try {
    done = run();
  } catch (error) {
    const message = error instanceof SfError ? error.describe() : String(error);
    append({ result: 'FAILED', jobId: error instanceof SfError ? error.jobId : null, message });
    throw error;
  }
  return append({ result: 'SUCCEEDED', ...done });
}
