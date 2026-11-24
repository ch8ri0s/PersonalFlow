// SPDX-License-Identifier: EUPL-1.2
/**
 * graphDeclutterPolicy — the per-mode declutter rule, stated once (Story 61.5).
 *
 * Pure module: no React, no Sigma, graphology imported **type-only**. A single
 * user-tunable connection-count threshold could not express the three rules the
 * two modes need at once (companies "never prune", contacts "≥1 mode edge",
 * tags "≥1 tagged contact"), so it was replaced by a policy per mode.
 *
 * It also owns `decideGraphEmptyState`: keeping that in the component would
 * force the hook layer to import a component module, and hooks→components is
 * already one of the baseline import cycles.
 */

import type { MultiGraph } from 'graphology';
import type { GraphNodeMode } from './useExpandCollapseGraph.positionCache';

/** The declutter rule for one graph node mode. */
export interface DeclutterPolicy {
  /** Entity type of the mode's hub nodes (`Company` / `Tag`). */
  hubEntityType: string;
  /** Relation type joining a hub to its contacts. */
  hubRelationType: string;
  /**
   * Minimum distinct seeded Contact neighbours a hub needs to stay visible.
   * `null` means "never prune this mode's hubs, whatever their headcount".
   */
  hubMinContacts: number | null;
}

/**
 * The mode's rule, or a throw.
 *
 * Deliberately an exhaustive `switch` with a `never`-typed default rather than
 * a `mode === 'tagLinked' ? … : …` ternary: a ternary would silently classify
 * any future mode as Company mode and then render its `declutter.reason.*` /
 * `emptyState.*` keys as raw key paths. Failing loudly is the cheaper bug.
 */
export function getDeclutterPolicy(mode: GraphNodeMode): DeclutterPolicy {
  switch (mode) {
    case 'workRelationships':
      return {
        hubEntityType: 'Company',
        hubRelationType: 'works_at',
        hubMinContacts: null,
      };
    case 'tagLinked':
      return {
        hubEntityType: 'Tag',
        hubRelationType: 'tagged_with',
        // Relaxed from 2 → 1: a tag is worth showing as soon as one contact
        // carries it. The original ">= 2 distinct contacts" rule hid every
        // single-use tag, and via the Step-2 contact cascade in
        // `applyMinConnectionsFilter` it then hid those contacts too — so a
        // database whose tags are each used once rendered a fully blank tag
        // view ("empty despite existing tags"). `1` still declutters: a Tag
        // entity with zero tagged contacts stays hidden, as do untagged
        // contacts.
        hubMinContacts: 1,
      };
    default: {
      const exhaustive: never = mode;
      throw new Error(`Unknown graph node mode: ${String(exhaustive)}`);
    }
  }
}

/**
 * Distinct seeded Contact neighbours of `hubId` on `relationType`.
 *
 * Three rules, all load-bearing:
 * - the graph is a `MultiGraph`, so two `tagged_with` rows between the same
 *   Tag and Contact are two real edges — dedupe through a `Set` of neighbour
 *   ids or a single-contact tag survives a `>= 2` gate;
 * - self-loops never count;
 * - only *seeded* neighbours whose `entityType` is `Contact` count — never
 *   hub↔hub, and never a non-seed node.
 */
export function countDistinctHubContacts(
  graph: MultiGraph,
  hubId: string,
  seedIdSet: Set<string>,
  relationType: string
): number {
  const contacts = new Set<string>();
  graph.forEachEdge(hubId, (_edge, edgeAttrs, source, target) => {
    if (edgeAttrs.relationType !== relationType) return;
    const neighborId = source === hubId ? target : source;
    if (neighborId === hubId) return; // self-loop
    if (!seedIdSet.has(neighborId)) return;
    if (!graph.hasNode(neighborId)) return;
    if (graph.getNodeAttribute(neighborId, 'entityType') !== 'Contact') return;
    contacts.add(neighborId);
  });
  return contacts.size;
}

/** Seed nodes bucketed into the two roles the empty-state decision needs. */
export interface SeedRoleCounts {
  contactSeedCount: number;
  hubSeedCount: number;
}

/** Count seed nodes by role for `mode`. Accepts anything with `entityType`. */
export function countSeedsByRole(
  seedNodes: readonly { entityType: string }[],
  mode: GraphNodeMode
): SeedRoleCounts {
  const { hubEntityType } = getDeclutterPolicy(mode);
  let contactSeedCount = 0;
  let hubSeedCount = 0;
  for (const node of seedNodes) {
    if (node.entityType === 'Contact') contactSeedCount++;
    if (node.entityType === hubEntityType) hubSeedCount++;
  }
  return { contactSeedCount, hubSeedCount };
}

/**
 * Post-prune survivor tally, read off the **graphology** graph the policy
 * itself just wrote.
 *
 * Deliberately NOT Sigma's `getNodeDisplayData`: Sigma can only be measured
 * while the canvas is mounted, and the empty-state decision is what unmounts
 * the canvas — sourcing the decision from Sigma makes it a permanent latch. The
 * chip is the other question ("what is not on screen right now?") and keeps
 * reading Sigma.
 */
export interface DeclutterSurvivors {
  /** Seed hub nodes still visible in graphology after pruning. */
  hubSurvivorCount: number;
  /** Seed Contact nodes still visible in graphology after pruning. */
  contactSurvivorCount: number;
}

export function summarizeDeclutterSurvivors(
  graph: MultiGraph,
  mode: GraphNodeMode
): DeclutterSurvivors {
  const { hubEntityType } = getDeclutterPolicy(mode);
  let hubSurvivorCount = 0;
  let contactSurvivorCount = 0;
  graph.forEachNode((_id, attrs) => {
    if (attrs.isSeed !== true || attrs.hidden === true) return;
    if (attrs.entityType === hubEntityType) hubSurvivorCount++;
    if (attrs.entityType === 'Contact') contactSurvivorCount++;
  });
  return { hubSurvivorCount, contactSurvivorCount };
}

/**
 * Which shell the graph host should render. `'error'` is the failed first
 * seed load (DW-79) — it is never produced by `decideGraphEmptyState`, which
 * judges data, only by the disclosure hook, which also sees the seed error.
 */
export type GraphEmptyDecision = 'canvas' | 'mode' | 'generic' | 'error';

/**
 * Decide the shell from **survivors**, not from how many hub entities were
 * fetched: 30 tags that each have one contact give `hubSeedCount: 30` and would
 * read as "plenty to draw", then the policy prunes all 30 and the user gets the
 * blank canvas this story exists to prevent.
 *
 * The generic card still keys on *seeds*, because "your database is empty" is a
 * different claim from "this mode has nothing to draw".
 *
 * Every count is clamped at `>= 0`: survivor and seed counts are read from two
 * different objects and can transiently disagree during a re-seed, and a
 * negative survivor count would trip an empty state on a healthy graph.
 */
export function decideGraphEmptyState({
  contactSeedCount,
  hubSeedCount,
  hubSurvivorCount,
}: SeedRoleCounts & { hubSurvivorCount: number }): GraphEmptyDecision {
  const contacts = Math.max(0, contactSeedCount);
  const hubs = Math.max(0, hubSeedCount);
  const survivingHubs = Math.max(0, hubSurvivorCount);
  if (contacts === 0 && hubs === 0) return 'generic';
  if (survivingHubs === 0) return 'mode';
  return 'canvas';
}
