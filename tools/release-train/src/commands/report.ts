import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Deps } from '../context.js';
import { readLedger } from '../core/ledger.js';
import { buildReport } from '../core/report.js';
import { commitTime } from '../git.js';
import { ledgerFile } from './shared.js';

/** `report [--ledger <path>]`: prints release metrics as markdown. Calls no org. */
export function runReport(args: string[], deps: Deps): void {
  const { values } = parseArgs({ args, options: { ledger: { type: 'string' } } });
  const path = values.ledger ? resolve(values.ledger) : ledgerFile(deps);
  if (values.ledger && !deps.files.exists(path)) throw new Error(`no ledger at ${path}`);
  deps.log(buildReport(readLedger(deps.files, path), (sha) => commitTime(deps, sha)));
}
