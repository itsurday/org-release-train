import { describe, expect, it } from 'vitest';
import { runSeedGen } from '../src/commands/seedGen.js';

const run = () => {
  const files = new Map<string, string>();
  runSeedGen(['--size', 'uat', '--as-of', '2026-12-07', '--out', 'data'], (_folder, name, content) =>
    files.set(name, content),
  );
  return files;
};

describe('seed-gen command', () => {
  it('produces byte-identical LF files on every run', () => {
    const first = run();
    expect([...first.keys()]).toEqual(['accounts.csv', 'opportunities.csv']);
    expect(run()).toEqual(first);
    for (const content of first.values()) expect(content).not.toContain('\r');
  });

  it('writes the headers that the bulk import expects', () => {
    const files = run();
    expect(files.get('accounts.csv')?.split('\n')[0]).toBe('Name,Seed_Key__c,Industry');
    expect(files.get('opportunities.csv')?.split('\n')[0]).toBe(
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
