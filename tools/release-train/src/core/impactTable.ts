/** One measurement of the stale pipeline. */
export interface ImpactRow {
  label: string;
  timestamp: string;
  threshold: number;
  count: number;
  amount: number;
  totalOpen: number;
}

const HEADER = '| Label | Timestamp | Threshold |';

/**
 * Adds a row at the end of the before/after table in `docs/impact.md`.
 *
 * @throws Error when the document has no such table.
 */
export function appendImpactRow(markdown: string, row: ImpactRow): string {
  const eol = markdown.includes('\r\n') ? '\r\n' : '\n';
  const lines = markdown.split(eol);
  const start = lines.findIndex((line) => line.startsWith(HEADER));
  if (start < 0) throw new Error(`the before/after table is missing: no line starts with "${HEADER}"`);
  let end = start;
  while (lines[end]?.startsWith('|')) end += 1;
  const { label, timestamp, threshold, count, amount, totalOpen } = row;
  lines.splice(end, 0, `| ${[label, timestamp, threshold, count, amount, totalOpen].join(' | ')} |`);
  return lines.join(eol);
}
