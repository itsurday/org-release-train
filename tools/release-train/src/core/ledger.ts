import { randomUUID } from 'node:crypto';
import type { Files } from '../context.js';

/** Where the ledger is, from the repository root. */
export const LEDGER_PATH = 'releases/ledger.json';

/** One step of a release, as it happened. */
export interface LedgerEntry {
  id: string;
  tag: string | null;
  sha: string;
  fromSha: string | null;
  target: string;
  step: 'validate' | 'promote' | 'export' | 'smoke' | 'recover';
  startedAt: string;
  endedAt: string;
  durationMs: number;
  result: 'SUCCEEDED' | 'FAILED';
  jobId: string | null;
  testLevel: string | null;
  changedCount: number;
  deletedCount: number;
  /** Custom fields and objects that the release deletes, so that `promote` can gate them again. */
  deletedFields: string[];
  deletedObjects: string[];
  /** `Object.Field`, on export steps only. */
  exportedField?: string;
  message: string;
}

export type NewEntry = Omit<LedgerEntry, 'id' | 'durationMs'>;

/** Removes tokens, usernames, org IDs and home folders, because the ledger is committed. */
export function scrub(text: string): string {
  return text
    // A session token starts with the org ID, so it must be removed before org IDs.
    .replace(/\b00D[A-Za-z0-9]{12,15}![\w.-]+/g, '<token>')
    .replace(/([A-Za-z]:[\\/]Users|\/home|\/Users)[\\/][^\\/\s"']+/g, '<home>')
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '<username>')
    .replace(/\b00D[A-Za-z0-9]{12}([A-Za-z0-9]{3})?\b/g, '<org-id>');
}

/**
 * All entries, oldest first.
 *
 * @throws Error when the file is not a JSON array.
 */
export function readLedger(files: Files, path: string): LedgerEntry[] {
  const content = files.read(path);
  if (content === undefined) return [];
  let entries: unknown;
  try {
    entries = JSON.parse(content);
  } catch {
    entries = undefined;
  }
  if (!Array.isArray(entries)) throw new Error(`the ledger ${path} is not a JSON array; fix it first`);
  return entries as LedgerEntry[];
}

/** The commit that the last successful promotion or recovery put on an org, if the ledger has one. */
export function deployedSha(entries: LedgerEntry[], target: string): string | undefined {
  return entries.findLast(
    (e) => (e.step === 'promote' || e.step === 'recover') && e.target === target && e.result === 'SUCCEEDED',
  )?.sha;
}

/** Adds one entry at the end. Earlier entries are never changed. */
export function appendEntry(files: Files, path: string, entry: NewEntry): LedgerEntry {
  const full: LedgerEntry = {
    id: randomUUID(),
    ...entry,
    durationMs: Date.parse(entry.endedAt) - Date.parse(entry.startedAt),
    message: scrub(entry.message).slice(0, 2000),
  };
  files.write(path, `${JSON.stringify([...readLedger(files, path), full], null, 2)}\n`);
  return full;
}
