import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseManifest, planRelease } from '../src/core/planRelease.js';
import { BASE_SHA, fakeDeps, fixture, HEAD_SHA, ROOT } from './fakes.js';

describe('parseManifest', () => {
  it('lists every member with its type', () => {
    expect(parseManifest(fixture('delta-destructive.xml'))).toEqual([
      { type: 'CustomField', name: 'Opportunity.Closed_Reason__c' },
      { type: 'CustomField', name: 'Opportunity.Legacy_Stale_Check__c' },
    ]);
  });

  it('returns nothing for an empty manifest', () => {
    expect(parseManifest('<Package><version>68.0</version></Package>')).toEqual([]);
  });
});

describe('planRelease', () => {
  it('builds the delta between two commits into .release/<to-sha>', () => {
    const { deps, files, calls } = fakeDeps({ deleted: fixture('delta-destructive.xml') });
    const plan = planRelease(deps, 'base', 'HEAD');
    expect(plan.fromSha).toBe(BASE_SHA);
    expect(plan.sha).toBe(HEAD_SHA);
    expect(plan.outputDir).toBe(join(ROOT, '.release', HEAD_SHA));
    expect(plan.apexClasses).toContain('StaleSweepBatch');
    expect(plan.deleted).toHaveLength(2);
    expect(files.read(join(plan.outputDir, 'sfdx-project.json'))).toBe('{"sourceApiVersion":"68.0"}');
    expect(calls[0]?.args).toEqual(
      expect.arrayContaining(['--from', BASE_SHA, '--to', HEAD_SHA, '--generate-delta']),
    );
  });

  it('keeps a force-app folder when the delta only deletes, because sf needs it to exist', () => {
    const { deps, files } = fakeDeps({ changed: '<Package/>', deleted: fixture('delta-destructive.xml') });
    const plan = planRelease(deps, 'base', 'HEAD');
    expect(files.exists(join(plan.outputDir, 'force-app', '.gitkeep'))).toBe(true);
  });
});

describe('config/test-map.json', () => {
  const repo = new URL('../../../', import.meta.url);
  const folder = new URL('force-app/main/default/classes/', repo);
  const classes = readdirSync(folder)
    .filter((name) => name.endsWith('.cls'))
    .map((name) => name.slice(0, -'.cls'.length));

  it('has an entry for every class and names only classes that exist', () => {
    const map = JSON.parse(readFileSync(new URL('config/test-map.json', repo), 'utf8')) as Record<
      string,
      string[]
    >;
    expect(Object.keys(map).sort()).toEqual([...classes].sort());
    for (const test of Object.values(map).flat()) {
      expect(existsSync(new URL(`${test}.cls`, folder)), test).toBe(true);
    }
  });
});
