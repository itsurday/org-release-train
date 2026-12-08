import { describe, expect, it } from 'vitest';
import { flagProblems, type FlagRow } from '../src/core/flagCheck.js';

const good: FlagRow = { Mode__c: 'DRY_RUN', Stale_Days__c: 90, Max_Records__c: 50000 };

describe('flagProblems', () => {
  it('accepts a good flag in either mode', () => {
    expect(flagProblems(good)).toEqual([]);
    expect(flagProblems({ ...good, Mode__c: 'APPLY' })).toEqual([]);
  });

  it('reports a missing record', () => {
    expect(flagProblems(undefined)).toEqual(['the Stale_Sweeper flag record is missing']);
  });

  it.each(['apply', 'OFF', null])('rejects mode %s', (mode) => {
    expect(flagProblems({ ...good, Mode__c: mode })).toEqual([`Mode__c is ${mode}, expected DRY_RUN or APPLY`]);
  });

  it.each([30, 365])('accepts %s stale days', (days) => {
    expect(flagProblems({ ...good, Stale_Days__c: days })).toEqual([]);
  });

  it.each([29, 366, null])('rejects %s stale days', (days) => {
    expect(flagProblems({ ...good, Stale_Days__c: days })).toEqual([`Stale_Days__c is ${days}, expected 30 to 365`]);
  });

  it.each([50001, null])('rejects a record cap of %s', (cap) => {
    expect(flagProblems({ ...good, Max_Records__c: cap })).toEqual([
      `Max_Records__c is ${cap}, expected at most 50000`,
    ]);
  });

  it('reports every problem at once', () => {
    expect(flagProblems({ Mode__c: 'OFF', Stale_Days__c: 1, Max_Records__c: 60000 })).toHaveLength(3);
  });
});
