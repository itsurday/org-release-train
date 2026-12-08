import { describe, expect, it } from 'vitest';
import { appendImpactRow } from '../src/core/impactTable.js';

const head = '| Label | Timestamp | Threshold | Open stale count | Open stale amount | Total open |\n|---|---|---|---|---|---|\n';
const row = { label: 'after', timestamp: '2026-12-07T12:00:00.000Z', threshold: 90, count: 2, amount: 10.5, totalOpen: 7 };
const line = '| after | 2026-12-07T12:00:00.000Z | 90 | 2 | 10.5 | 7 |';

describe('appendImpactRow', () => {
  it('adds the row at the end of the table', () => {
    const doc = `# Impact\n\n${head}| before | t | 90 | 1 | 1 | 1 |\n\n## Limits\n`;
    expect(appendImpactRow(doc, row)).toBe(`# Impact\n\n${head}| before | t | 90 | 1 | 1 | 1 |\n${line}\n\n## Limits\n`);
  });

  it('keeps CRLF line endings', () => {
    expect(appendImpactRow(head.replaceAll('\n', '\r\n'), row)).toBe(`${head}${line}\n`.replaceAll('\n', '\r\n'));
  });

  it('refuses a document without the table', () => {
    expect(() => appendImpactRow('# Impact\n', row)).toThrow('table');
  });
});
