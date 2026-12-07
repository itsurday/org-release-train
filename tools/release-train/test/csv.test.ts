import { describe, expect, it } from 'vitest';
import { toCsv } from '../src/seed/csv.js';

describe('toCsv', () => {
  it('joins rows with LF and ends with a newline', () => {
    expect(toCsv(['A', 'B'], [['x', 1]])).toBe('A,B\nx,1\n');
  });

  it('quotes cells that contain a comma, a quote or a line break', () => {
    expect(toCsv(['A'], [['a,b'], ['say "hi"'], ['l1\nl2']])).toBe(
      'A\n"a,b"\n"say ""hi"""\n"l1\nl2"\n',
    );
  });
});
