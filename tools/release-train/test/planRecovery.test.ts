import { describe, expect, it } from 'vitest';
import { badDelta, manifestXml, planRecovery } from '../src/core/planRecovery.js';
import { parseManifest } from '../src/core/planRelease.js';

const changed = { type: 'CustomMetadata', name: 'Feature_Flag.Stale_Sweeper' };
const added = { type: 'ApexClass', name: 'Added' };
const removed = { type: 'CustomField', name: 'Opportunity.Legacy_Stale_Check__c' };
const none = { added: [], changed: [], deleted: [] };

describe('planRecovery', () => {
  it('redeploys the last good version of a changed component', () => {
    expect(planRecovery({ ...none, changed: [changed] })).toEqual({ deploy: [changed], destroy: [], warnings: [] });
  });

  it('puts a component added in the bad ref into the destructive manifest', () => {
    expect(planRecovery({ ...none, added: [added] })).toEqual({ deploy: [], destroy: [added], warnings: [] });
  });

  it('redeploys a deleted component and warns that data does not come back', () => {
    const plan = planRecovery({ ...none, deleted: [removed] });
    expect(plan.deploy).toEqual([removed]);
    expect(plan.destroy).toEqual([]);
    expect(plan.warnings).toEqual([
      'metadata restored, data NOT restored (see ADR 0003): CustomField Opportunity.Legacy_Stale_Check__c',
    ]);
  });
});

describe('badDelta', () => {
  it('tells added from modified with the reverse delta', () => {
    const forward = { changed: [changed, added], deleted: [removed] };
    const reverse = { changed: [changed, removed], deleted: [added] };
    expect(badDelta(forward, reverse)).toEqual({ added: [added], changed: [changed], deleted: [removed] });
  });
});

describe('manifestXml', () => {
  it('groups members by type, and can be read back', () => {
    const xml = manifestXml([added, removed, { type: 'ApexClass', name: 'Other' }], '68.0');
    expect(parseManifest(xml)).toEqual([added, { type: 'ApexClass', name: 'Other' }, removed]);
    expect(xml).toContain('<version>68.0</version>');
  });

  it('writes an empty manifest for a deploy that only deletes', () => {
    expect(parseManifest(manifestXml([], '68.0'))).toEqual([]);
  });
});
