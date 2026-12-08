/** Maps an Apex class or trigger name to the test classes that cover it. */
export type TestMap = Record<string, string[]>;

/** The test level of a deployment. `tests` is empty for `RunLocalTests`. */
export interface TestChoice {
  testLevel: 'RunSpecifiedTests' | 'RunLocalTests';
  tests: string[];
}

/**
 * Chooses the tests for a delta deployment. If every changed class has an entry in the map, runs the
 * mapped tests plus `SmokeTests`. If one class has no entry, runs all local tests.
 */
export function chooseTestLevel(apexClasses: string[], testMap: TestMap): TestChoice {
  const tests = new Set(['SmokeTests']);
  for (const name of apexClasses) {
    const mapped = Object.hasOwn(testMap, name) ? testMap[name] : undefined;
    if (!mapped) return { testLevel: 'RunLocalTests', tests: [] };
    for (const test of mapped) tests.add(test);
  }
  return { testLevel: 'RunSpecifiedTests', tests: [...tests].sort() };
}
