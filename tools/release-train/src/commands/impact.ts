import { join } from 'node:path';
import { parseArgs } from 'node:util';
import type { Deps } from '../context.js';
import { appendImpactRow } from '../core/impactTable.js';
import { ORG, queryRecords, required } from './shared.js';

/** Digits only, because the value is part of the query. */
const DAYS = /^[1-9]\d{0,3}$/;
/** Nothing that could break the markdown table. */
const LABEL = /^[A-Za-z0-9][\w .-]{0,59}$/;

/**
 * `impact --target <alias> --threshold <days> --label <text>`: counts the stale pipeline and adds
 * one row to `docs/impact.md`. The stale rule is that of `StaleSweepBatch`; the date literals use
 * the time zone of the querying user, as `Date.today()` does in Apex.
 */
export function runImpact(args: string[], deps: Deps): void {
  const { values } = parseArgs({
    args,
    options: { target: { type: 'string' }, threshold: { type: 'string' }, label: { type: 'string' } },
  });
  const target = required(values.target, '--target', ORG);
  const days = required(values.threshold, '--threshold', DAYS);
  const label = required(values.label, '--label', LABEL);

  const totals = (where: string) => {
    const soql = `SELECT COUNT(Id) total, SUM(Amount) amount FROM Opportunity WHERE ${where}`;
    const [row] = queryRecords(deps, soql, target) as { total?: number; amount?: number | null }[];
    if (row?.total === undefined) throw new Error(`the count query on ${target} returned no row`);
    // SUM over no rows is null.
    return { total: row.total, amount: row.amount ?? 0 };
  };
  const stale = totals(`IsClosed = false AND CloseDate < TODAY AND Last_Customer_Touch__c < N_DAYS_AGO:${days}`);
  const open = totals('IsClosed = false');

  const path = join(deps.root, 'docs', 'impact.md');
  const document = deps.files.read(path);
  if (document === undefined) throw new Error('docs/impact.md is missing');
  deps.files.write(
    path,
    appendImpactRow(document, {
      label,
      timestamp: deps.now().toISOString(),
      threshold: Number(days),
      count: stale.total,
      amount: stale.amount,
      totalOpen: open.total,
    }),
  );
  deps.log(`${target}: ${stale.total} of ${open.total} open opportunities are stale at ${days} days (${stale.amount})`);
}
