import { describe, expect, it } from 'vitest';
import type { LedgerEntry } from '../src/core/ledger.js';
import { buildReport } from '../src/core/report.js';
import { fixture } from './fakes.js';

const entries = JSON.parse(fixture('ledger-sample.json')) as LedgerEntry[];
const commitTimes: Record<string, string> = {
  '1': '2026-12-08T09:10:00.000Z',
  '2': '2026-12-07T10:00:00.000Z',
  '3': '2026-12-10T09:59:18.000Z',
};
const report = (list = entries) =>
  buildReport(list, (sha) => {
    const time = commitTimes[sha[0] ?? ''];
    return time ? new Date(time) : undefined;
  });

describe('buildReport', () => {
  it('gives a change-failure rate of 33% for three releases with one recovery', () => {
    expect(report()).toContain('Change-failure rate: 33% (1 of 3 releases)');
  });

  it('computes each row', () => {
    const text = report();
    expect(text).toContain('## rt-prod-like');
    expect(text).toContain('| v1.0.0 | 1h 0m | 2m 0s | 45s | no | - | - |');
    expect(text).toContain('| v1.1.0 | 2d 0h | 3m 5s | 1m 0s | no | - | - |');
    expect(text).toContain('| v1.1.1 | 42s | 1m 30s | 30s | yes | 8m 0s | 3m 0s |');
  });

  it('counts a failed recovery as a failure that is not recovered', () => {
    const failed = entries.map((e) => (e.step === 'recover' ? { ...e, result: 'FAILED' as const } : e));
    const text = report(failed);
    expect(text).toContain('| v1.1.1 | 42s | 1m 30s | 30s | FAILED | - | - |');
    expect(text).toContain('33% (1 of 3 releases)');
  });

  it('keeps each org apart and names an untagged release by its commit', () => {
    const uat = entries.slice(0, 2).map((e) => ({ ...e, target: 'rt-uat', tag: null, sha: 'f'.repeat(40) }));
    const text = report([...entries, ...uat]);
    expect(text).toContain('## rt-uat');
    expect(text).toContain('| fffffff | n/a |');
    expect(text).toContain('Change-failure rate: 0% (0 of 1 releases)');
    expect(text).toContain('33% (1 of 3 releases)');
  });

  it('says when nothing was promoted', () => {
    expect(report([])).toBe('No promoted releases in the ledger.');
  });
});
