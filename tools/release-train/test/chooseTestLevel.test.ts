import { describe, expect, it } from 'vitest';
import { chooseTestLevel, type TestMap } from '../src/core/chooseTestLevel.js';

const map: TestMap = {
  Alpha: ['AlphaTest', 'SharedTest'],
  Beta: ['SharedTest', 'BetaTest'],
};

describe('chooseTestLevel', () => {
  it('runs the union of the mapped tests plus SmokeTests, sorted and without repeats', () => {
    expect(chooseTestLevel(['Beta', 'Alpha'], map)).toEqual({
      testLevel: 'RunSpecifiedTests',
      tests: ['AlphaTest', 'BetaTest', 'SharedTest', 'SmokeTests'],
    });
  });

  it('runs all local tests when any changed class has no entry', () => {
    expect(chooseTestLevel(['Alpha', 'Unmapped'], map)).toEqual({
      testLevel: 'RunLocalTests',
      tests: [],
    });
  });

  it('runs only SmokeTests when no Apex changed', () => {
    expect(chooseTestLevel([], map)).toEqual({
      testLevel: 'RunSpecifiedTests',
      tests: ['SmokeTests'],
    });
  });

  it('treats a class named like an object property as unmapped', () => {
    expect(chooseTestLevel(['constructor'], map).testLevel).toBe('RunLocalTests');
  });
});
