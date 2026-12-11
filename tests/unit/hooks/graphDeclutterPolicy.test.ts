// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for graphDeclutterPolicy (Story 61.5) — the per-mode declutter
 * rule and the survivor-based empty-state decision.
 */

import { describe, it, expect } from 'vitest';
import { MultiGraph } from 'graphology';
import {
  getDeclutterPolicy,
  countDistinctHubContacts,
  countSeedsByRole,
  summarizeDeclutterSurvivors,
  decideGraphEmptyState,
} from '../../../src/renderer/src/hooks/domain/graphDeclutterPolicy';
import type { GraphNodeMode } from '../../../src/renderer/src/hooks/domain/useGraphModel.positionCache';

function addNode(
  g: MultiGraph,
  id: string,
  entityType: string,
  options: { isSeed?: boolean; hidden?: boolean } = {}
) {
  g.addNode(id, {
    entityType,
    isSeed: options.isSeed ?? true,
    hidden: options.hidden ?? false,
    x: 0,
    y: 0,
  });
}

function addEdge(
  g: MultiGraph,
  from: string,
  to: string,
  relationType: string
) {
  g.addEdge(from, to, { relationType });
}

describe('getDeclutterPolicy', () => {
  it('returns the Company-mode policy: never prune hubs or contacts, works_at hub relation', () => {
    expect(getDeclutterPolicy('workRelationships')).toEqual({
      hubEntityType: 'Company',
      hubRelationType: 'works_at',
      hubMinContacts: null,
      pruneContacts: false,
    });
  });

  it('returns the Tag-mode policy: prune below 1 distinct contact, hide untagged contacts', () => {
    expect(getDeclutterPolicy('tagLinked')).toEqual({
      hubEntityType: 'Tag',
      hubRelationType: 'tagged_with',
      hubMinContacts: 1,
      pruneContacts: true,
    });
  });

  it('throws loudly on an unknown mode rather than silently defaulting', () => {
    expect(() => getDeclutterPolicy('somethingElse' as GraphNodeMode)).toThrow(
      /Unknown graph node mode/
    );
  });
});

describe('countDistinctHubContacts', () => {
  it('counts each distinct seeded Contact neighbor once', () => {
    const g = new MultiGraph();
    addNode(g, 'tag1', 'Tag');
    addNode(g, 'c1', 'Contact');
    addNode(g, 'c2', 'Contact');
    addEdge(g, 'c1', 'tag1', 'tagged_with');
    addEdge(g, 'c2', 'tag1', 'tagged_with');

    const count = countDistinctHubContacts(
      g,
      'tag1',
      new Set(['tag1', 'c1', 'c2']),
      'tagged_with'
    );
    expect(count).toBe(2);
  });

  it('dedupes parallel edges — a MultiGraph can have two edges for one relationship', () => {
    const g = new MultiGraph();
    addNode(g, 'tag1', 'Tag');
    addNode(g, 'c1', 'Contact');
    // Two tagged_with edges between the same pair — must still count as 1.
    addEdge(g, 'c1', 'tag1', 'tagged_with');
    addEdge(g, 'c1', 'tag1', 'tagged_with');

    const count = countDistinctHubContacts(
      g,
      'tag1',
      new Set(['tag1', 'c1']),
      'tagged_with'
    );
    expect(count).toBe(1);
  });

  it('ignores edges of a different relation type', () => {
    const g = new MultiGraph();
    addNode(g, 'co1', 'Company');
    addNode(g, 'c1', 'Contact');
    addEdge(g, 'c1', 'co1', 'reports_to'); // not the hub relation

    const count = countDistinctHubContacts(
      g,
      'co1',
      new Set(['co1', 'c1']),
      'works_at'
    );
    expect(count).toBe(0);
  });

  it('excludes a self-loop', () => {
    const g = new MultiGraph();
    addNode(g, 'tag1', 'Tag');
    addEdge(g, 'tag1', 'tag1', 'tagged_with');

    const count = countDistinctHubContacts(
      g,
      'tag1',
      new Set(['tag1']),
      'tagged_with'
    );
    expect(count).toBe(0);
  });

  it('excludes a neighbor that is not in the seed set', () => {
    const g = new MultiGraph();
    addNode(g, 'tag1', 'Tag');
    addNode(g, 'c1', 'Contact', { isSeed: false }); // expanded, not seeded
    addEdge(g, 'c1', 'tag1', 'tagged_with');

    const count = countDistinctHubContacts(
      g,
      'tag1',
      new Set(['tag1']), // c1 deliberately excluded from the seed set
      'tagged_with'
    );
    expect(count).toBe(0);
  });

  it('excludes a neighbor whose entityType is not Contact (never hub↔hub)', () => {
    const g = new MultiGraph();
    addNode(g, 'tag1', 'Tag');
    addNode(g, 'co1', 'Company');
    addEdge(g, 'co1', 'tag1', 'tagged_with'); // hypothetical hub-to-hub edge

    const count = countDistinctHubContacts(
      g,
      'tag1',
      new Set(['tag1', 'co1']),
      'tagged_with'
    );
    expect(count).toBe(0);
  });

  it('counts a neighbor regardless of which endpoint the hub is', () => {
    const g = new MultiGraph();
    addNode(g, 'tag1', 'Tag');
    addNode(g, 'c1', 'Contact');
    // Edge direction is tag -> contact here, reversed from the usual case.
    addEdge(g, 'tag1', 'c1', 'tagged_with');

    const count = countDistinctHubContacts(
      g,
      'tag1',
      new Set(['tag1', 'c1']),
      'tagged_with'
    );
    expect(count).toBe(1);
  });
});

describe('countSeedsByRole', () => {
  it('buckets seeds into contacts and the mode hub type (Company)', () => {
    const counts = countSeedsByRole(
      [
        { entityType: 'Contact' },
        { entityType: 'Contact' },
        { entityType: 'Company' },
        { entityType: 'Tag' }, // irrelevant to Company mode, not counted as a hub
      ],
      'workRelationships'
    );
    expect(counts).toEqual({ contactSeedCount: 2, hubSeedCount: 1 });
  });

  it('buckets seeds into contacts and the mode hub type (Tag)', () => {
    const counts = countSeedsByRole(
      [
        { entityType: 'Contact' },
        { entityType: 'Tag' },
        { entityType: 'Tag' },
        { entityType: 'Company' }, // irrelevant to Tag mode
      ],
      'tagLinked'
    );
    expect(counts).toEqual({ contactSeedCount: 1, hubSeedCount: 2 });
  });

  it('returns zero counts for an empty seed list', () => {
    expect(countSeedsByRole([], 'workRelationships')).toEqual({
      contactSeedCount: 0,
      hubSeedCount: 0,
    });
  });
});

describe('summarizeDeclutterSurvivors', () => {
  it('counts only visible (isSeed && !hidden) nodes, by role', () => {
    const g = new MultiGraph();
    addNode(g, 'co1', 'Company');
    addNode(g, 'co2', 'Company', { hidden: true });
    addNode(g, 'c1', 'Contact');
    addNode(g, 'c2', 'Contact', { hidden: true });

    const survivors = summarizeDeclutterSurvivors(g, 'workRelationships');
    expect(survivors).toEqual({
      hubSurvivorCount: 1,
      contactSurvivorCount: 1,
    });
  });

  it('excludes non-seed nodes even when visible', () => {
    const g = new MultiGraph();
    addNode(g, 'expanded', 'Contact', { isSeed: false });

    const survivors = summarizeDeclutterSurvivors(g, 'workRelationships');
    expect(survivors).toEqual({ hubSurvivorCount: 0, contactSurvivorCount: 0 });
  });

  it('counts Tag-mode hubs as Tags, not Companies', () => {
    const g = new MultiGraph();
    addNode(g, 'tag1', 'Tag');
    addNode(g, 'co1', 'Company'); // off-topology in Tag mode, still a seed

    const survivors = summarizeDeclutterSurvivors(g, 'tagLinked');
    expect(survivors.hubSurvivorCount).toBe(1); // tag1 only
  });
});

describe('decideGraphEmptyState', () => {
  it('returns "generic" when there are no contact or hub seeds at all', () => {
    expect(
      decideGraphEmptyState({
        contactSeedCount: 0,
        hubSeedCount: 0,
        hubSurvivorCount: 0,
        contactSurvivorCount: 0,
      })
    ).toBe('generic');
  });

  it('returns "generic" when hubs exist but no contact does (Story 90.8)', () => {
    // Companies or tags without a single contact are still an empty network:
    // the host offers the ways in, whatever the mode.
    expect(
      decideGraphEmptyState({
        contactSeedCount: 0,
        hubSeedCount: 4,
        hubSurvivorCount: 4,
        contactSurvivorCount: 0,
      })
    ).toBe('generic');
  });

  it('returns "mode" when contacts exist but no hub and no contact survived', () => {
    // Tag mode: 30 contacts, no tag carried by any of them.
    expect(
      decideGraphEmptyState({
        contactSeedCount: 30,
        hubSeedCount: 30,
        hubSurvivorCount: 0,
        contactSurvivorCount: 0,
      })
    ).toBe('mode');
  });

  it('returns "canvas" when at least one hub survived', () => {
    expect(
      decideGraphEmptyState({
        contactSeedCount: 5,
        hubSeedCount: 2,
        hubSurvivorCount: 1,
        contactSurvivorCount: 0,
      })
    ).toBe('canvas');
  });

  it('returns "canvas" when contacts survive with no hub at all (Story 90.8)', () => {
    // Company mode: imported contacts, zero companies — every contact is drawn.
    expect(
      decideGraphEmptyState({
        contactSeedCount: 5,
        hubSeedCount: 0,
        hubSurvivorCount: 0,
        contactSurvivorCount: 5,
      })
    ).toBe('canvas');
  });

  it('clamps negative counts to zero rather than producing a false empty state', () => {
    // Survivor and seed counts are read from two different objects and can
    // transiently disagree during a re-seed.
    expect(
      decideGraphEmptyState({
        contactSeedCount: 5,
        hubSeedCount: 2,
        hubSurvivorCount: -1,
        contactSurvivorCount: -2,
      })
    ).toBe('mode'); // clamped to 0 survivors, not treated as "healthy"

    expect(
      decideGraphEmptyState({
        contactSeedCount: -3,
        hubSeedCount: -1,
        hubSurvivorCount: 0,
        contactSurvivorCount: 0,
      })
    ).toBe('generic'); // clamped to 0 seeds, not a negative-seed edge case
  });
});
