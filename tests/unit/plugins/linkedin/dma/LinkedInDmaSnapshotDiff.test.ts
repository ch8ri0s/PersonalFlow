// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedInDmaSnapshotDiff tests (Story 59.3) — pure function, no I/O.
 * Exhaustive truth table for AC2/AC6/AC8.
 */
import { describe, it, expect } from 'vitest';
import {
  diffSnapshots,
  normalizePosition,
  type DmaConnectionView,
} from '../../../../../src/plugins/linkedin/dma/LinkedInDmaSnapshotDiff';

function view(overrides: Partial<DmaConnectionView> = {}): DmaConnectionView {
  return {
    remoteId: 'url:linkedin.com/in/jane',
    entityId: 'entity-1',
    company: 'Acme',
    position: 'Engineer',
    snapshotDate: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function maps(
  prevOverrides: Partial<DmaConnectionView> | null,
  nextOverrides: Partial<DmaConnectionView> | null
): [Map<string, DmaConnectionView>, Map<string, DmaConnectionView>] {
  const prev = new Map<string, DmaConnectionView>();
  const next = new Map<string, DmaConnectionView>();
  if (prevOverrides) {
    const v = view(prevOverrides);
    prev.set(v.remoteId, v);
  }
  if (nextOverrides) {
    const v = view(nextOverrides);
    next.set(v.remoteId, v);
  }
  return [prev, next];
}

describe('normalizePosition', () => {
  it('trims, lowercases, and collapses internal whitespace', () => {
    expect(normalizePosition('Senior  Engineer ')).toBe('senior engineer');
    expect(normalizePosition('senior engineer')).toBe('senior engineer');
  });
});

describe('diffSnapshots', () => {
  it('emits one event on a company change', () => {
    const [prev, next] = maps(
      { company: 'OldCo' },
      { company: 'NewCo', snapshotDate: '2026-02-01T00:00:00.000Z' }
    );
    const changes = diffSnapshots(prev, next);
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      remoteId: 'url:linkedin.com/in/jane',
      entityId: 'entity-1',
      oldCompany: 'OldCo',
      newCompany: 'NewCo',
      oldPosition: 'Engineer',
      newPosition: 'Engineer',
      prevSnapshotDate: '2026-01-01T00:00:00.000Z',
      nextSnapshotDate: '2026-02-01T00:00:00.000Z',
    });
  });

  it('emits one event on a position change (AC2: position-only changes DO emit)', () => {
    const [prev, next] = maps(
      { position: 'Engineer' },
      { position: 'Senior Engineer' }
    );
    const changes = diffSnapshots(prev, next);
    expect(changes).toHaveLength(1);
    expect(changes[0].oldPosition).toBe('Engineer');
    expect(changes[0].newPosition).toBe('Senior Engineer');
    expect(changes[0].oldCompany).toBe(changes[0].newCompany);
  });

  it('emits exactly ONE event when both company AND position change', () => {
    const [prev, next] = maps(
      { company: 'OldCo', position: 'Engineer' },
      { company: 'NewCo', position: 'Staff Engineer' }
    );
    const changes = diffSnapshots(prev, next);
    expect(changes).toHaveLength(1);
    expect(changes[0].newCompany).toBe('NewCo');
    expect(changes[0].newPosition).toBe('Staff Engineer');
  });

  it('does not emit for a legal-suffix/case/whitespace-only company difference', () => {
    const [prev, next] = maps(
      { company: 'Acme, Inc.' },
      { company: 'Acme Inc' }
    );
    expect(diffSnapshots(prev, next)).toHaveLength(0);
  });

  it('does not emit for a legal-suffix + case + whitespace combo', () => {
    const [prev, next] = maps(
      { company: '  ACME,  LLC ' },
      { company: 'acme llc' }
    );
    expect(diffSnapshots(prev, next)).toHaveLength(0);
  });

  it('does not emit for a case/whitespace-only position difference', () => {
    const [prev, next] = maps(
      { position: 'Senior Engineer ' },
      { position: 'senior engineer' }
    );
    expect(diffSnapshots(prev, next)).toHaveLength(0);
  });

  it('does not emit for a new-only connection (present in next, absent from prev)', () => {
    const [prev, next] = maps(null, { company: 'NewCo' });
    expect(diffSnapshots(prev, next)).toHaveLength(0);
  });

  it('does not emit for a dropped-only connection (present in prev, absent from next)', () => {
    const [prev, next] = maps({ company: 'OldCo' }, null);
    expect(diffSnapshots(prev, next)).toHaveLength(0);
  });

  it('emits nothing when prev is empty (AC6: first-snapshot baseline)', () => {
    const prev = new Map<string, DmaConnectionView>();
    const next = new Map<string, DmaConnectionView>();
    next.set('r1', view({ remoteId: 'r1' }));
    expect(diffSnapshots(prev, next)).toHaveLength(0);
  });

  it('does not emit when the company is one-sided null (prev has it, next is null)', () => {
    const [prev, next] = maps({ company: 'OldCo' }, { company: null });
    expect(diffSnapshots(prev, next)).toHaveLength(0);
  });

  it('does not emit when the company is one-sided null (prev is null, next has it)', () => {
    const [prev, next] = maps({ company: null }, { company: 'NewCo' });
    expect(diffSnapshots(prev, next)).toHaveLength(0);
  });

  it('does not emit when the position is one-sided empty string', () => {
    const [prev, next] = maps({ position: 'Engineer' }, { position: '' });
    expect(diffSnapshots(prev, next)).toHaveLength(0);
  });

  it('does not emit when both fields are unchanged', () => {
    const [prev, next] = maps({}, {});
    expect(diffSnapshots(prev, next)).toHaveLength(0);
  });
});
