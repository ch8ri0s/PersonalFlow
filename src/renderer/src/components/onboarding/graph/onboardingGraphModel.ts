// SPDX-License-Identifier: EUPL-1.2
/**
 * The onboarding graph pane's model (Story 93.2), pure: which nodes are drawn
 * and where they sit.
 *
 * - Sampling: past `DRAW_NODE_THRESHOLD` nodes, contacts are drawn first, in
 *   arrival order, oldest first, leaving room for at most 25% organisations;
 *   then the organisations holding the most of those drawn contacts fill that
 *   room, so the picture is stable as more arrive.
 * - Layout: positions persist per id across refetches (even while a node is
 *   not drawn); a new node gets a deterministic place inside a fixed extent,
 *   so the camera never has to refit and nothing already drawn moves.
 * - Sizes: an organisation is at least 1.5× a contact's diameter and grows
 *   with its contacts, so sigma's label grid (largest node wins a cell) keeps
 *   the biggest organisations' labels. "You" is the largest node.
 */
import type { OnboardingGraphView } from '../../../types/kg-api-core';

/** Most nodes drawn (contacts + organisations); tune by measurement. */
export const DRAW_NODE_THRESHOLD = 2000;
/** Organisations take at most this share of a sampled budget. */
export const ORGANISATION_SHARE = 0.25;

/** The "You" node: the person onboarding, joined to the drawn graph. */
export const YOU_NODE_ID = '__onboarding-you__';

/** Node sizes (radius, screen px). */
export const CONTACT_SIZE = 3;
export const ORGANISATION_MIN_SIZE = CONTACT_SIZE * 1.5;
export const ORGANISATION_MAX_SIZE = 9;
export const YOU_SIZE = 10;
/** An organisation reaches `ORGANISATION_MAX_SIZE` at about this many contacts. */
export const ORGANISATION_SIZE_FULL_AT = 512;

/** Positions live in [-LAYOUT_EXTENT, LAYOUT_EXTENT] on both axes. */
export const LAYOUT_EXTENT = 100;

export interface Point {
  x: number;
  y: number;
}

export interface DrawnOrganisation {
  id: string;
  name: string;
  /** Distinct contacts linked to it in the snapshot. */
  contactCount: number;
  size: number;
}

export interface DrawnLink {
  contactId: string;
  organisationId: string;
}

export interface DrawnGraph {
  /** Drawn contact ids, arrival order. */
  contacts: string[];
  /** Drawn organisations, arrival order. */
  organisations: DrawnOrganisation[];
  /** Links whose two ends are both drawn, one per pair. */
  links: DrawnLink[];
  /** Ids joined to "You": every drawn organisation and every drawn contact with no drawn organisation. */
  youLinks: string[];
  /** True totals, for the legend. */
  contactTotal: number;
  organisationTotal: number;
}

/**
 * Log scale from `ORGANISATION_MIN_SIZE` (no contacts) to
 * `ORGANISATION_MAX_SIZE` (about `ORGANISATION_SIZE_FULL_AT` contacts), so a
 * bigger organisation stays bigger across the whole range.
 */
export function organisationSize(contactCount: number): number {
  const scale = Math.min(
    1,
    Math.log2(1 + Math.max(0, contactCount)) /
      Math.log2(1 + ORGANISATION_SIZE_FULL_AT)
  );
  return (
    ORGANISATION_MIN_SIZE +
    (ORGANISATION_MAX_SIZE - ORGANISATION_MIN_SIZE) * scale
  );
}

/** One link per (contact, organisation) pair. */
function dedupeLinks(links: readonly DrawnLink[]): DrawnLink[] {
  const seen = new Set<string>();
  return links.filter((link) => {
    const key = `${link.contactId}\u0000${link.organisationId}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function countByOrganisation(links: readonly DrawnLink[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const link of links) {
    counts.set(link.organisationId, (counts.get(link.organisationId) ?? 0) + 1);
  }
  return counts;
}

/**
 * Organisations linked to the most drawn contacts first, then the most
 * contacts overall, then arrival order.
 */
function pickOrganisations(
  snapshot: OnboardingGraphView,
  drawnCounts: Map<string, number>,
  counts: Map<string, number>,
  budget: number
): Set<string> {
  const ranked = snapshot.organisations
    .map((org, index) => ({
      id: org.id,
      index,
      drawn: drawnCounts.get(org.id) ?? 0,
      count: counts.get(org.id) ?? 0,
    }))
    .sort(
      (a, b) => b.drawn - a.drawn || b.count - a.count || a.index - b.index
    );
  return new Set(ranked.slice(0, budget).map((org) => org.id));
}

export function selectDrawn(
  snapshot: OnboardingGraphView,
  threshold: number = DRAW_NODE_THRESHOLD
): DrawnGraph {
  const allLinks = dedupeLinks(snapshot.links);
  const counts = countByOrganisation(allLinks);
  const organisationCount = snapshot.organisations.length;
  const sampled = snapshot.contacts.length + organisationCount > threshold;
  const organisationBudget = Math.min(
    organisationCount,
    Math.floor(threshold * ORGANISATION_SHARE)
  );

  const contactBudget = sampled
    ? Math.max(0, threshold - organisationBudget)
    : snapshot.contacts.length;
  const contacts = snapshot.contacts
    .slice(0, contactBudget)
    .map((contact) => contact.id);
  const contactIds = new Set(contacts);
  const contactLinks = allLinks.filter((link) =>
    contactIds.has(link.contactId)
  );

  const organisationIds = sampled
    ? pickOrganisations(
        snapshot,
        countByOrganisation(contactLinks),
        counts,
        organisationBudget
      )
    : new Set(snapshot.organisations.map((org) => org.id));

  const organisations = snapshot.organisations
    .filter((org) => organisationIds.has(org.id))
    .map((org) => {
      const contactCount = counts.get(org.id) ?? 0;
      return {
        id: org.id,
        name: org.name,
        contactCount,
        size: organisationSize(contactCount),
      };
    });
  const links = contactLinks.filter((link) =>
    organisationIds.has(link.organisationId)
  );
  const linked = new Set(links.map((link) => link.contactId));

  return {
    contacts,
    organisations,
    links,
    youLinks: [
      ...organisations.map((org) => org.id),
      ...contacts.filter((id) => !linked.has(id)),
    ],
    contactTotal: snapshot.contactTotal,
    organisationTotal: snapshot.organisationTotal,
  };
}

/** Two stable pseudo-random numbers in [0, 1) from an id (FNV-1a). */
function hashUnit(id: string, salt: number): number {
  let hash = 0x811c9dc5 ^ salt;
  for (let i = 0; i < id.length; i += 1) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) / 0x100000000;
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** Organisations sit on a ring band around "You"; contacts without one inside it. */
const ORGANISATION_INNER = 30;
const ORGANISATION_OUTER = 82;
const ORGANISATION_SLOTS = Math.floor(DRAW_NODE_THRESHOLD * ORGANISATION_SHARE);
const LOOSE_INNER = 8;
const LOOSE_OUTER = 24;
const CLUSTER_RADIUS = 9;

function polar(centre: Point, radius: number, angle: number): Point {
  return {
    x: centre.x + radius * Math.cos(angle),
    y: centre.y + radius * Math.sin(angle),
  };
}

function organisationPoint(id: string, slot: number): Point {
  const capped = Math.min(slot, ORGANISATION_SLOTS);
  const band = ORGANISATION_OUTER - ORGANISATION_INNER;
  const radius =
    slot < ORGANISATION_SLOTS
      ? ORGANISATION_INNER + band * Math.sqrt(capped / ORGANISATION_SLOTS)
      : ORGANISATION_OUTER - 6 * hashUnit(id, 1);
  return polar({ x: 0, y: 0 }, radius, slot * GOLDEN_ANGLE);
}

function contactPoint(id: string, organisation: Point | undefined): Point {
  const angle = 2 * Math.PI * hashUnit(id, 2);
  const spread = Math.sqrt(hashUnit(id, 3));
  if (organisation) {
    return polar(organisation, 2 + CLUSTER_RADIUS * spread, angle);
  }
  return polar(
    { x: 0, y: 0 },
    LOOSE_INNER + (LOOSE_OUTER - LOOSE_INNER) * spread,
    angle
  );
}

/**
 * What the layout carries across calls: every position it ever assigned
 * (drawn now or not, so a node that leaves and returns keeps its place) and
 * the next organisation spiral slot, which only grows (so a new organisation
 * never takes a slot another one held).
 */
export interface LayoutState {
  readonly positions: ReadonlyMap<string, Point>;
  readonly nextOrganisationSlot: number;
}

export function createLayoutState(): LayoutState {
  return { positions: new Map(), nextOrganisationSlot: 0 };
}

export interface LayoutResult {
  /** Positions of every drawn node plus "You". */
  positions: Map<string, Point>;
  /** Pass to the next call. */
  state: LayoutState;
}

/**
 * Positions for every drawn node plus "You". A node placed before keeps its
 * position; a new organisation takes the next spiral slot; a new contact sits
 * around its first drawn organisation, or near "You" when it has none.
 */
export function layout(drawn: DrawnGraph, state: LayoutState): LayoutResult {
  const known = new Map(state.positions);
  let slot = state.nextOrganisationSlot;
  const positions = new Map<string, Point>();
  positions.set(YOU_NODE_ID, { x: 0, y: 0 });

  for (const org of drawn.organisations) {
    let point = known.get(org.id);
    if (!point) {
      point = organisationPoint(org.id, slot);
      slot += 1;
      known.set(org.id, point);
    }
    positions.set(org.id, point);
  }

  const organisationOf = new Map<string, string>();
  for (const link of drawn.links) {
    if (!organisationOf.has(link.contactId)) {
      organisationOf.set(link.contactId, link.organisationId);
    }
  }
  for (const id of drawn.contacts) {
    let point = known.get(id);
    if (!point) {
      const organisationId = organisationOf.get(id);
      point = contactPoint(
        id,
        organisationId ? positions.get(organisationId) : undefined
      );
      known.set(id, point);
    }
    positions.set(id, point);
  }
  return { positions, state: { positions: known, nextOrganisationSlot: slot } };
}

/**
 * A helper joined to "You" (Story 93.8): an assistant or local AI set up in
 * step 2, drawn as a pill with its full name. Derived in the onboarding
 * pages layer; the pane only draws it.
 */
export interface GraphHelper {
  /** Stable: `assistant` or `localAi`. */
  id: string;
  /** The full, translated name shown in the pill. */
  name: string;
}

/** One caption sentence, keyed by the helper it is about. */
export interface GraphHelperSentence {
  /** The helper id (`assistant` or `localAi`). */
  id: string;
  text: string;
}

export interface GraphHelpers {
  /** Helpers drawn joined to "You". */
  nodes: GraphHelper[];
  /** Caption sentences (the pills are `aria-hidden`; this is their text). */
  sentences: GraphHelperSentence[];
}

export const NO_GRAPH_HELPERS: GraphHelpers = { nodes: [], sentences: [] };

/**
 * Helper slots, in graph coordinates (y up, like sigma): fixed points top
 * right, outside the organisation band (radius 30–82) and inside the
 * layout extent, so a pill never moves. Contacts clustered around the
 * outermost organisations reach about radius 93, so with a few hundred
 * organisations a pill can sit over some of their contacts. The assistant
 * slot is above the local AI slot; an unknown id takes the last slot.
 */
const HELPER_SLOTS: Readonly<Record<string, Point>> = {
  assistant: { x: 60, y: 72 },
  localAi: { x: 84, y: 38 },
};

export function helperPoint(id: string): Point {
  return HELPER_SLOTS[id] ?? HELPER_SLOTS.localAi;
}
