import type { Component } from './planRelease.js';

/** What the bad ref did to the last good one. */
export interface BadDelta {
  added: Component[];
  changed: Component[];
  deleted: Component[];
}

/** What brings an org from the bad ref back to the last good state (ADR 0003). */
export interface RecoveryPlan {
  /** Redeployed with their last good versions. */
  deploy: Component[];
  /** Deleted, because the last good state did not have them. */
  destroy: Component[];
  warnings: string[];
}

const key = (component: Component): string => `${component.type} ${component.name}`;

/**
 * Splits the delta of a release into added, changed and deleted. A package manifest lists added and
 * changed components together; the additions are what the reverse delta would delete.
 *
 * @param forward the delta from the last good ref to the bad ref
 * @param reverse the delta from the bad ref to the last good ref
 */
export function badDelta(
  forward: { changed: Component[]; deleted: Component[] },
  reverse: { deleted: Component[] },
): BadDelta {
  const added = new Set(reverse.deleted.map(key));
  return {
    added: reverse.deleted,
    changed: forward.changed.filter((c) => !added.has(key(c))),
    deleted: forward.deleted,
  };
}

/** Plans a roll forward to the last good state. Redeployed metadata never brings data back. */
export function planRecovery({ added, changed, deleted }: BadDelta): RecoveryPlan {
  return {
    deploy: [...changed, ...deleted],
    destroy: added,
    warnings:
      deleted.length > 0
        ? [`metadata restored, data NOT restored (see ADR 0003): ${deleted.map(key).join(', ')}`]
        : [],
  };
}

/** A package manifest. Names are written as they are, because they come from a manifest. */
export function manifestXml(components: Component[], apiVersion: string): string {
  const types = [...new Set(components.map((c) => c.type))].map((type) =>
    [
      '    <types>',
      ...components.filter((c) => c.type === type).map((c) => `        <members>${c.name}</members>`),
      `        <name>${type}</name>`,
      '    </types>',
    ].join('\n'),
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Package xmlns="http://soap.sforce.com/2006/04/metadata">',
    ...types,
    `    <version>${apiVersion}</version>`,
    '</Package>',
    '',
  ].join('\n');
}
