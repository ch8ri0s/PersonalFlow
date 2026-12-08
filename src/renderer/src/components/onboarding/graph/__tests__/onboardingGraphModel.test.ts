// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 93.2 — the graph pane's sampling and layout: threshold boundary,
 * 10k → ≤ threshold, organisation share, arrival-order contacts, stable
 * positions, "You" links and the ≥1.5× organisation size.
 */
import { describe, it, expect } from 'vitest';
import type { OnboardingGraphView } from '../../../../types/kg-api-core';
import {
  CONTACT_SIZE,
  DRAW_NODE_THRESHOLD,
  LAYOUT_EXTENT,
  ORGANISATION_MIN_SIZE,
  ORGANISATION_SHARE,
  YOU_NODE_ID,
  YOU_SIZE,
  layout,
  organisationSize,
  selectDrawn,
} from '../onboardingGraphModel';

/** `contacts` contacts, `orgs` organisations, contact i works at org i % orgs. */
function snapshotOf(
  contacts: number,
  orgs: number,
  linked = contacts
): OnboardingGraphView {
  const contactRows = Array.from({ length: contacts }, (_, i) => ({
    id: `c${i}`,
  }));
  const orgRows = Array.from({ length: orgs }, (_, i) => ({
    id: `o${i}`,
    name: `Org ${i}`,
  }));
  const links =
    orgs === 0
      ? []
      : contactRows.slice(0, linked).map((c, i) => ({
          contactId: c.id,
          organisationId: `o${i % orgs}`,
        }));
  return {
    contactTotal: contacts,
    organisationTotal: orgs,
    contacts: contactRows,
    organisations: orgRows,
    links,
  };
}

describe('selectDrawn', () => {
  it('draws everything at the threshold boundary', () => {
    const drawn = selectDrawn(snapshotOf(90, 10), 100);
    expect(drawn.contacts).toHaveLength(90);
    expect(drawn.organisations).toHaveLength(10);
  });

  it('samples one node past the threshold', () => {
    const drawn = selectDrawn(snapshotOf(91, 10), 100);
    expect(drawn.contacts.length + drawn.organisations.length).toBe(100);
  });

  it('draws at most the threshold from 10,000 contacts and keeps the true totals', () => {
    const snapshot = snapshotOf(10000, 800);
    const drawn = selectDrawn(snapshot);
    expect(
      drawn.contacts.length + drawn.organisations.length
    ).toBeLessThanOrEqual(DRAW_NODE_THRESHOLD);
    expect(drawn.contactTotal).toBe(10000);
    expect(drawn.organisationTotal).toBe(800);
  });

  it('gives organisations at most 25% of a sampled budget, the largest first', () => {
    // o0 gets the most contacts: every contact i works at o(i % 800), and
    // the first 50 contacts also work at o799.
    const snapshot = snapshotOf(10000, 800);
    snapshot.links.push(
      ...Array.from({ length: 50 }, (_, i) => ({
        contactId: `c${i}`,
        organisationId: 'o799',
      }))
    );
    const drawn = selectDrawn(snapshot);
    expect(drawn.organisations.length).toBe(
      Math.floor(DRAW_NODE_THRESHOLD * ORGANISATION_SHARE)
    );
    expect(drawn.organisations.map((o) => o.id)).toContain('o799');
    // Ties keep arrival order, so the earliest organisations fill the rest.
    expect(drawn.organisations.map((o) => o.id)).toContain('o0');
    expect(drawn.organisations.map((o) => o.id)).not.toContain('o798');
  });

  it('fills the rest with contacts in arrival order, oldest first', () => {
    const drawn = selectDrawn(snapshotOf(5000, 10));
    expect(drawn.contacts).toHaveLength(DRAW_NODE_THRESHOLD - 10);
    expect(drawn.contacts[0]).toBe('c0');
    expect(drawn.contacts.at(-1)).toBe(`c${DRAW_NODE_THRESHOLD - 11}`);
  });

  it('keeps the sample stable as more contacts arrive', () => {
    const before = selectDrawn(snapshotOf(4000, 10));
    const after = selectDrawn(snapshotOf(6000, 10));
    expect(after.contacts).toEqual(before.contacts);
  });

  it('keeps only links whose two ends are drawn', () => {
    const drawn = selectDrawn(snapshotOf(5000, 10));
    const contacts = new Set(drawn.contacts);
    expect(drawn.links.every((l) => contacts.has(l.contactId))).toBe(true);
  });

  it('joins "You" to every drawn organisation and every contact without one', () => {
    const drawn = selectDrawn(snapshotOf(6, 2, 4));
    expect(drawn.youLinks).toEqual(['o0', 'o1', 'c4', 'c5']);
  });

  it('organisations are at least 1.5× a contact and grow with their contacts', () => {
    expect(ORGANISATION_MIN_SIZE).toBeGreaterThanOrEqual(CONTACT_SIZE * 1.5);
    expect(organisationSize(0)).toBeGreaterThanOrEqual(CONTACT_SIZE * 1.5);
    expect(organisationSize(40)).toBeGreaterThan(organisationSize(2));
    expect(organisationSize(100000)).toBeLessThan(YOU_SIZE);
    const drawn = selectDrawn(snapshotOf(20, 3));
    for (const org of drawn.organisations) {
      expect(org.size).toBeGreaterThanOrEqual(CONTACT_SIZE * 1.5);
    }
  });
});

describe('layout', () => {
  it('places "You" at the centre and every drawn node inside the fixed extent', () => {
    const drawn = selectDrawn(snapshotOf(2000, 600));
    const positions = layout(drawn, new Map());
    expect(positions.get(YOU_NODE_ID)).toEqual({ x: 0, y: 0 });
    expect(positions.size).toBe(
      drawn.contacts.length + drawn.organisations.length + 1
    );
    for (const point of positions.values()) {
      expect(Math.abs(point.x)).toBeLessThanOrEqual(LAYOUT_EXTENT);
      expect(Math.abs(point.y)).toBeLessThanOrEqual(LAYOUT_EXTENT);
    }
  });

  it('keeps positions per id across refetches', () => {
    const first = layout(selectDrawn(snapshotOf(40, 4)), new Map());
    const second = layout(selectDrawn(snapshotOf(80, 8)), first);
    for (const [id, point] of first) {
      expect(second.get(id)).toEqual(point);
    }
  });

  it('keeps a contact where it was when it later gains an organisation', () => {
    const loose = selectDrawn(snapshotOf(3, 0));
    const first = layout(loose, new Map());
    const second = layout(selectDrawn(snapshotOf(3, 1)), first);
    expect(second.get('c0')).toEqual(first.get('c0'));
  });

  it('is deterministic for the same input', () => {
    const drawn = selectDrawn(snapshotOf(30, 3));
    expect(layout(drawn, new Map())).toEqual(layout(drawn, new Map()));
  });
});
