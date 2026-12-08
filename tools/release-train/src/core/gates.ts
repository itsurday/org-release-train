import type { LedgerEntry } from './ledger.js';

/** Where the export of a field is written, from the repository root. */
export const exportPath = (field: string): string => `releases/exports/${field}.csv`;

/**
 * The validation that allows a promotion: the newest validation of this commit on this org, if it
 * succeeded and has a job ID.
 */
export function findValidation(
  entries: LedgerEntry[],
  sha: string,
  target: string,
): (LedgerEntry & { jobId: string }) | undefined {
  const last = entries.findLast((e) => e.step === 'validate' && e.sha === sha && e.target === target);
  return last?.result === 'SUCCEEDED' && last.jobId ? { ...last, jobId: last.jobId } : undefined;
}

export interface DeletionRequest {
  deletedFields: string[];
  deletedObjects: string[];
  allowDestructive: boolean;
  target: string;
  entries: LedgerEntry[];
  hasExport: (field: string) => boolean;
}

/**
 * Why a deletion must not go ahead, or null when it may (ADR 0003). Deleting a field or an object
 * deletes data. A field also needs an export file whose newest export succeeded on the same org.
 */
export function deletionProblem(request: DeletionRequest): string | null {
  const { deletedFields, deletedObjects, allowDestructive, target, entries, hasExport } = request;
  const doomed = [...deletedFields, ...deletedObjects];
  if (doomed.length === 0) return null;
  if (!allowDestructive) {
    return `refused: this release deletes data (${doomed.join(', ')}); add --allow-destructive`;
  }
  const missing = deletedFields.filter((field) => {
    const last = entries.findLast((e) => e.step === 'export' && e.exportedField === field);
    return !(hasExport(field) && last?.result === 'SUCCEEDED' && last.target === target);
  });
  if (missing.length === 0) return null;
  return `refused: no export from ${target} for ${missing.map((f) => `${f} (${exportPath(f)})`).join(', ')}`;
}
