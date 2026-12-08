import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { appendEntry, LEDGER_PATH, readLedger, scrub, type NewEntry } from '../src/core/ledger.js';
import { memoryFiles } from './fakes.js';

const path = join('repo', LEDGER_PATH);
const entry = (step: NewEntry['step']): NewEntry => ({
  tag: null,
  sha: 'abc',
  fromSha: null,
  target: 'rt-uat',
  step,
  startedAt: '2026-12-07T12:00:00.000Z',
  endedAt: '2026-12-07T12:00:05.000Z',
  result: 'SUCCEEDED',
  jobId: 'job',
  testLevel: null,
  changedCount: 1,
  deletedCount: 0,
  deletedFields: [],
  deletedObjects: [],
  message: '',
});

describe('ledger', () => {
  it('keeps earlier entries when one is appended', () => {
    const files = memoryFiles();
    appendEntry(files, path, entry('validate'));
    const [first] = readLedger(files, path);
    appendEntry(files, path, entry('promote'));
    const all = readLedger(files, path);
    expect(all.map((e) => e.step)).toEqual(['validate', 'promote']);
    expect(all[0]).toEqual(first);
    expect(all[0]?.durationMs).toBe(5000);
    expect(all[0]?.id).not.toBe(all[1]?.id);
  });

  it('starts empty when there is no file', () => {
    expect(readLedger(memoryFiles(), path)).toEqual([]);
  });

  it.each(['not json', '{"a":1}'])('refuses to overwrite a damaged ledger: %s', (content) => {
    const files = memoryFiles();
    files.write(path, content);
    expect(() => appendEntry(files, path, entry('validate'))).toThrow(/ledger/);
    expect(files.read(path)).toBe(content);
  });

  // Joined at run time, so that a repository search for org IDs or usernames finds nothing.
  const fakeOrgId = ['00', 'DEm000001abcd'].join('');
  const fakeUsername = ['test-abc', 'example.com'].join('@');

  it('removes session tokens and home folders from messages', () => {
    expect(scrub(`Bad token ${fakeOrgId}!AQEAQ.fake_token-part end`)).toBe('Bad token <token> end');
    expect(scrub(String.raw`ENOENT C:\Users\someone\x and /home/someone/y`)).toBe(
      String.raw`ENOENT <home>\x and <home>/y`,
    );
  });

  it('removes usernames and org IDs from messages', () => {
    expect(scrub(`No auth for ${fakeUsername} in ${fakeOrgId}EAA`)).toBe(
      'No auth for <username> in <org-id>',
    );
  });
});
