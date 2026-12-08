// SPDX-License-Identifier: EUPL-1.2
/**
 * The onboarding graph pane's model (Story 93.2), pure: which nodes are drawn
 * and where they sit.
 *
 * - Sampling: past `DRAW_NODE_THRESHOLD` nodes, organisations with the most
 *   contacts take at most 25% of the budget, then contacts fill the rest in
 *   arrival order, oldest first, so the picture is stable as more arrive.
 * - Layout: positions persist per id across refetches; a new node gets a
 *   deterministic place (from its id) inside a fixed extent, so the camera
 *   never has to refit and nothing already drawn moves.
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

/** Positions live in [-LAYOUT_EXTENT, LAYOUT_EXTENT] on both axes. */
export const LAYOUT_EXTENT = 100;

export interface Point {
  x: number;
  y: number;
}

export interface DrawnOrganisation {
  id: string;
  name: string;
  /** Contacts linked to it in the snapshot. */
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
  /** Links whose two ends are both drawn. */
  links: DrawnLink[];
  /** Ids joined to "You": every drawn organisation and every drawn contact with no drawn organisation. */
  youLinks: string[];
  /** True totals, for the legend. */
  contactTotal: number;
  organisationTotal: number;
}

export function organisationSize(contactCount: number): number {
  return Math.min(
    ORGANISATION_MAX_SIZE,
    ORGANISATION_MIN_SIZE + 1.2 * Math.log2(1 + Math.max(0, contactCount))
  );
}

function countContacts(snapshot: OnboardingGraphView): Map<string, number> {
  const counts = new Map<string, number>();
  for (const link of snapshot.links) {
    counts.set(link.organisationId, (counts.get(link.organisationId) ?? 0) + 1);
  }
  return counts;
}

/** Organisations with the most contacts first; arrival order breaks ties. */
function pickOrganisations(
  snapshot: OnboardingGraphView,
  counts: Map<string, number>,
  budget: number
): Set<string> {
  const ranked = snapshot.organisations
    .map((org, index) => ({
      id: org.id,
      index,
      count: counts.get(org.id) ?? 0,
    }))
    .sort((a, b) => b.count - a.count || a.index - b.index);
  return new Set(ranked.slice(0, budget).map((org) => org.id));
}

export function selectDrawn(
  snapshot: OnboardingGraphView,
  threshold: number = DRAW_NODE_THRESHOLD
): DrawnGraph {
  const counts = countContacts(snapshot);
  const nodeCount = snapshot.contacts.length + snapshot.organisations.length;
  const sampled = nodeCount > threshold;

  const organisationIds = sampled
    ? pickOrganisations(
        snapshot,
        counts,
        Math.floor(threshold * ORGANISATION_SHARE)
      )
    : new Set(snapshot.organisations.map((org) => org.id));
  const contactBudget = sampled
    ? Math.max(0, threshold - organisationIds.size)
    : snapshot.contacts.length;
  const contacts = snapshot.contacts
    .slice(0, contactBudget)
    .map((contact) => contact.id);
  const contactIds = new Set(contacts);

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
  const links = snapshot.links.filter(
    (link) =>
      contactIds.has(link.contactId) && organisationIds.has(link.organisationId)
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
 * Positions for every drawn node plus "You". A node already placed keeps its
 * position; a new organisation takes the next spiral slot; a new contact sits
 * around its first drawn organisation, or near "You" when it has none.
 */
export function layout(
  drawn: DrawnGraph,
  previousPositions: ReadonlyMap<string, Point>
): Map<string, Point> {
  const positions = new Map<string, Point>();
  positions.set(YOU_NODE_ID, { x: 0, y: 0 });

  let slot = drawn.organisations.filter((org) =>
    previousPositions.has(org.id)
  ).length;
  for (const org of drawn.organisations) {
    const kept = previousPositions.get(org.id);
    if (kept) {
      positions.set(org.id, kept);
    } else {
      positions.set(org.id, organisationPoint(org.id, slot));
      slot += 1;
    }
  }

  const organisationOf = new Map<string, string>();
  for (const link of drawn.links) {
    if (!organisationOf.has(link.contactId)) {
      organisationOf.set(link.contactId, link.organisationId);
    }
  }
  for (const id of drawn.contacts) {
    const kept = previousPositions.get(id);
    const organisationId = organisationOf.get(id);
    positions.set(
      id,
      kept ??
        contactPoint(
          id,
          organisationId ? positions.get(organisationId) : undefined
        )
    );
  }
  return positions;
}
