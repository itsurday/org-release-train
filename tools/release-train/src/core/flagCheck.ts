/** A flag row for the Stale Sweeper. */
export interface FlagRow {
  Mode__c: string | null;
  Stale_Days__c: number | null;
  Max_Records__c: number | null;
}

/**
 * The problems in a flag row. Checks that mode is DRY_RUN or APPLY, stale days are between
 * 30 and 365, and max records are at most 50000. Returns one message per problem, in order.
 */
export function flagProblems(row: FlagRow | undefined): string[] {
  const problems: string[] = [];

  if (row === undefined) {
    return ['the Stale_Sweeper flag record is missing'];
  }

  if (row.Mode__c !== 'DRY_RUN' && row.Mode__c !== 'APPLY') {
    problems.push(`Mode__c is ${row.Mode__c}, expected DRY_RUN or APPLY`);
  }

  if (
    row.Stale_Days__c === null ||
    row.Stale_Days__c < 30 ||
    row.Stale_Days__c > 365
  ) {
    problems.push(`Stale_Days__c is ${row.Stale_Days__c}, expected 30 to 365`);
  }

  if (row.Max_Records__c === null || row.Max_Records__c > 50000) {
    problems.push(`Max_Records__c is ${row.Max_Records__c}, expected at most 50000`);
  }

  return problems;
}
