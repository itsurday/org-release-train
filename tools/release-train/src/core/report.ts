import type { LedgerEntry } from './ledger.js';

const HEADER = [
  '| Release | Lead time | Validation | Deploy | Recovered | Time to recover | Recovery run |',
  '|---|---|---|---|---|---|---|',
];

function duration(ms: number | undefined): string {
  if (ms === undefined) return 'n/a';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.floor(s / 86400)}d ${Math.floor((s % 86400) / 3600)}h`;
}

/**
 * Release metrics from the ledger, as markdown: one table and one change-failure rate per org, so
 * that a release that went to two orgs is not counted twice.
 *
 * A release is the first successful promotion of a commit to an org. It failed when the ledger has a
 * recovery from that commit, whether or not the recovery worked. "Time to recover" runs from the end
 * of the promotion to the end of the recovery, which is how long the bad release was live.
 *
 * @param commitTime when a commit was made, or undefined when git does not have it
 */
export function buildReport(entries: LedgerEntry[], commitTime: (sha: string) => Date | undefined): string {
  const succeeded = (e: LedgerEntry) => e.result === 'SUCCEEDED';
  const promotions = entries.filter((e) => e.step === 'promote' && succeeded(e));
  if (promotions.length === 0) return 'No promoted releases in the ledger.';

  return [...new Set(promotions.map((e) => e.target))]
    .map((target) => {
      const onTarget = entries.filter((e) => e.target === target);
      const releases = promotions.filter(
        (e, i) => e.target === target && promotions.findIndex((o) => o.sha === e.sha && o.target === target) === i,
      );
      let failed = 0;
      const rows = releases.map((release) => {
        const end = Date.parse(release.endedAt);
        const committed = commitTime(release.sha);
        const validation = onTarget
          .slice(0, onTarget.indexOf(release))
          .findLast((e) => e.step === 'validate' && e.sha === release.sha && succeeded(e));
        const recoveries = onTarget.filter((e) => e.step === 'recover' && e.fromSha === release.sha);
        const recovery = recoveries.find(succeeded);
        if (recoveries.length > 0) failed += 1;
        const cells = [
          release.tag ?? release.sha.slice(0, 7),
          duration(committed && end - committed.getTime()),
          duration(validation?.durationMs),
          duration(release.durationMs),
          recovery ? 'yes' : recoveries.length > 0 ? 'FAILED' : 'no',
          recovery ? duration(Date.parse(recovery.endedAt) - end) : '-',
          recovery ? duration(recovery.durationMs) : '-',
        ];
        return `| ${cells.join(' | ')} |`;
      });
      const rate = Math.round((100 * failed) / releases.length);
      return [
        `## ${target}`,
        '',
        ...HEADER,
        ...rows,
        '',
        `Change-failure rate: ${rate}% (${failed} of ${releases.length} releases)`,
      ].join('\n');
    })
    .join('\n\n');
}
