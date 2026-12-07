/**
 * Builds CSV text with LF line endings, quoting cells only when needed (RFC 4180).
 *
 * @param header - Column names.
 * @param rows - Cell values, one array per row.
 * @returns The CSV text, ending with a newline.
 */
export function toCsv(header: string[], rows: (string | number)[][]): string {
  const cell = (value: string | number): string => {
    const text = String(value);
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [header, ...rows].map((row) => `${row.map(cell).join(',')}\n`).join('');
}
