import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { runSeedGen } from '../src/commands/seedGen.js';

// Temporary output stays inside the package (ignored by git), not in the system temp folder.
const root = mkdtempSync(join(resolve('coverage-tmp-')));
afterAll(() => rmSync(root, { recursive: true, force: true }));

const run = (dir: string) =>
  runSeedGen(['--size', 'uat', '--as-of', '2026-12-07', '--out', join(root, dir)]);
const read = (dir: string, file: string) => readFileSync(join(root, dir, file), 'utf8');

describe('seed-gen command', () => {
  it('writes byte-identical LF files on every run', () => {
    run('a');
    run('b');
    for (const file of ['accounts.csv', 'opportunities.csv']) {
      expect(read('a', file)).toBe(read('b', file));
      expect(read('a', file)).not.toContain('\r');
    }
  });

  it('writes the headers that the bulk import expects', () => {
    run('c');
    expect(read('c', 'accounts.csv').split('\n')[0]).toBe('Name,Seed_Key__c,Industry');
    expect(read('c', 'opportunities.csv').split('\n')[0]).toBe(
      'Name,Seed_Key__c,Account.Seed_Key__c,StageName,Amount,CloseDate,Last_Customer_Touch__c',
    );
  });

  it.each([
    [['--size', 'huge', '--as-of', '2026-12-07', '--out', 'x'], /--size/],
    [['--size', 'uat', '--out', 'x'], /--as-of/],
    [['--size', 'uat', '--as-of', '2026-12-07'], /--out/],
  ])('rejects bad arguments %j', (args, message) => {
    expect(() => runSeedGen(args)).toThrow(message);
  });
});
