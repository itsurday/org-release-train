import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { toCsv } from '../seed/csv.js';
import { generate, SIZES, type Size } from '../seed/generate.js';

/** Writes one output file. Tests pass their own, so they need no disk. */
export type WriteFile = (folder: string, name: string, content: string) => void;

const writeToDisk: WriteFile = (folder, name, content) => {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, name), content);
};

const isSize = (value: string): value is Size => Object.hasOwn(SIZES, value);

/**
 * `seed-gen --size <uat|prod-like> --as-of <yyyy-mm-dd> --out <folder>`: writes accounts.csv and
 * opportunities.csv.
 *
 * @throws Error when an argument is missing or invalid.
 */
export function runSeedGen(args: string[], write: WriteFile = writeToDisk): void {
  const { values } = parseArgs({
    args,
    options: { size: { type: 'string' }, 'as-of': { type: 'string' }, out: { type: 'string' } },
  });
  const { size, 'as-of': asOf, out } = values;
  if (!size || !isSize(size)) throw new Error(`--size must be one of ${Object.keys(SIZES).join(', ')}`);
  if (!asOf) throw new Error('--as-of <yyyy-mm-dd> is required');
  if (!out) throw new Error('--out <folder> is required');

  const { accounts, opportunities } = generate({ size, asOf });
  write(
    out,
    'accounts.csv',
    toCsv(
      ['Name', 'Seed_Key__c', 'Industry'],
      accounts.map((a) => [a.name, a.seedKey, a.industry]),
    ),
  );
  write(
    out,
    'opportunities.csv',
    toCsv(
      ['Name', 'Seed_Key__c', 'Account.Seed_Key__c', 'StageName', 'Amount', 'CloseDate', 'Last_Customer_Touch__c'],
      opportunities.map((o) => [
        o.name, o.seedKey, o.accountSeedKey, o.stageName, o.amount, o.closeDate, o.lastCustomerTouch,
      ]),
    ),
  );
  console.log(`Wrote ${accounts.length} accounts and ${opportunities.length} opportunities to ${out}`);
}
