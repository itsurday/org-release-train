interface TestRunJson {
  summary?: { outcome?: string; testsRan?: number };
  tests?: { FullName?: string; Outcome?: string; Message?: string | null }[];
}

/**
 * What is wrong with the `result` of `sf apex run test --json`; empty when the tests passed. A run
 * without a summary (it outlived `--wait`) or without tests is a problem, not a pass.
 */
export function testRunProblems(result: unknown): string[] {
  const { summary, tests = [] } = (result ?? {}) as TestRunJson;
  if (!summary) return ['the test run gave no result; it may still be running'];
  if (!summary.testsRan) return ['no tests ran'];
  const failures = tests
    .filter((t) => t.Outcome !== 'Pass' && t.Outcome !== 'Skip')
    .map((t) => `${t.FullName}: ${t.Message ?? t.Outcome}`);
  if (failures.length > 0) return failures;
  return summary.outcome === 'Passed' ? [] : [`test run outcome: ${summary.outcome}`];
}
