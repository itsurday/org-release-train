import { describe, expect, it } from 'vitest';
import { generate, isStale, SIZES } from '../src/seed/generate.js';

const AS_OF = '2026-12-07';
const DAY_MS = 86_400_000;
const daysFromAsOf = (date: string) => (Date.parse(date) - Date.parse(AS_OF)) / DAY_MS;

const prodLike = generate({ size: 'prod-like', asOf: AS_OF });

describe('generate', () => {
  it('is deterministic for the same size and as-of date', () => {
    expect(generate({ size: 'uat', asOf: AS_OF })).toEqual(generate({ size: 'uat', asOf: AS_OF }));
  });

  it.each([
    ['uat', 400, 2000],
    ['prod-like', 4000, 20000],
  ] as const)('produces the %s row counts', (size, accounts, opportunities) => {
    const data = generate({ size, asOf: AS_OF });
    expect(data.accounts).toHaveLength(accounts);
    expect(data.opportunities).toHaveLength(opportunities);
    expect(SIZES[size]).toEqual({ accounts, opportunities });
  });

  it('gives unique seed keys and names that fit the field', () => {
    for (const rows of [prodLike.accounts, prodLike.opportunities]) {
      expect(new Set(rows.map((r) => r.seedKey)).size).toBe(rows.length);
      expect(Math.max(...rows.map((r) => r.seedKey.length))).toBeLessThanOrEqual(20);
    }
    expect(new Set(prodLike.accounts.map((a) => a.name)).size).toBe(prodLike.accounts.length);
  });

  it('links every opportunity to an existing account', () => {
    const keys = new Set(prodLike.accounts.map((a) => a.seedKey));
    expect(prodLike.opportunities.every((o) => keys.has(o.accountSeedKey))).toBe(true);
  });

  it('keeps amounts and dates in range', () => {
    for (const o of prodLike.opportunities) {
      expect(o.amount).toBeGreaterThanOrEqual(500);
      expect(o.amount).toBeLessThanOrEqual(60_000);
      expect(daysFromAsOf(o.closeDate)).toBeGreaterThanOrEqual(-400);
      expect(daysFromAsOf(o.closeDate)).toBeLessThanOrEqual(60);
      expect(daysFromAsOf(o.lastCustomerTouch)).toBeLessThanOrEqual(0);
    }
  });

  it('keeps about 70 percent of opportunities open', () => {
    const open = prodLike.opportunities.filter((o) => !o.stageName.startsWith('Closed'));
    expect(open.length / prodLike.opportunities.length).toBeCloseTo(0.7, 1);
  });

  it.each(['uat', 'prod-like'] as const)('has the target stale shares in %s', (size) => {
    const { opportunities } = generate({ size, asOf: AS_OF });
    const share = (days: number) =>
      opportunities.filter((o) => isStale(o, AS_OF, days)).length / opportunities.length;
    expect(Math.abs(share(90) - 0.3)).toBeLessThanOrEqual(0.03);
    expect(Math.abs(share(120) - 0.22)).toBeLessThanOrEqual(0.03);
  });

  it.each(['2026-13-01', '2026-02-30', '07/12/2026', ''])('rejects the as-of date "%s"', (asOf) => {
    expect(() => generate({ size: 'uat', asOf })).toThrow(/as-of/);
  });
});

describe('isStale', () => {
  const base = { stageName: 'Prospecting', closeDate: '2026-12-06', lastCustomerTouch: '2026-09-07' };

  it('needs open, past close date and a touch older than N days', () => {
    expect(isStale(base, AS_OF, 90)).toBe(true);
    expect(isStale({ ...base, lastCustomerTouch: '2026-09-08' }, AS_OF, 90)).toBe(false);
    expect(isStale({ ...base, closeDate: AS_OF }, AS_OF, 90)).toBe(false);
    expect(isStale({ ...base, stageName: 'Closed Won' }, AS_OF, 90)).toBe(false);
  });
});
