// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for annotateSearchResults (Story 61.4) — every row of the spec's
 * annotation matrix, including the absent-probe and empty-list cases.
 */

import { describe, it, expect, vi } from 'vitest';
import { annotateSearchResults } from '../../../../src/renderer/src/components/RelationshipGraph/graphSearchVisibility';

const VISIBLE = 'entity-visible';
const ABSENT = 'entity-absent';
const HIDDEN = 'entity-reducer-hidden';

/** Probe standing in for `getNodeDisplayData(id)?.hidden !== true`. */
function probe(visibleIds: string[]) {
  return vi.fn((id: string) => visibleIds.includes(id));
}

describe('annotateSearchResults', () => {
  it('does not flag a result that is visible in the current mode', () => {
    const annotated = annotateSearchResults(
      [{ id: VISIBLE, name: 'Nora Vale' }],
      probe([VISIBLE])
    );

    expect(annotated).toEqual([
      { id: VISIBLE, name: 'Nora Vale', notInThisView: false },
    ]);
  });

  it('flags a result that has no node in the graph at all', () => {
    const annotated = annotateSearchResults(
      [{ id: ABSENT, name: 'Uma Solo' }],
      probe([VISIBLE])
    );

    expect(annotated[0].notInThisView).toBe(true);
  });

  it('flags a result that is present but hidden by the reducer', () => {
    // The probe collapses "orphan / pruned / filtered" into one false — the
    // annotation layer must not care which of the three it was.
    const annotated = annotateSearchResults(
      [{ id: HIDDEN, name: 'Milo Reed' }],
      probe([VISIBLE])
    );

    expect(annotated[0].notInThisView).toBe(true);
  });

  it('never flags anything when no probe is available', () => {
    // Canvas unmounted / ref not yet populated: badging everything "hidden"
    // would be a lie, so nothing is flagged.
    const annotated = annotateSearchResults([
      { id: ABSENT },
      { id: HIDDEN },
      { id: VISIBLE },
    ]);

    expect(annotated.map((r) => r.notInThisView)).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('returns an empty list for an empty list, with and without a probe', () => {
    const withProbe = probe([]);

    expect(annotateSearchResults([], withProbe)).toEqual([]);
    expect(annotateSearchResults([])).toEqual([]);
    expect(withProbe).not.toHaveBeenCalled();
  });

  it('preserves every other field on the row and probes each id once', () => {
    const isVisible = probe([VISIBLE]);
    const annotated = annotateSearchResults(
      [
        { id: VISIBLE, name: 'Nora Vale', type: 'Contact', extra: 42 },
        { id: ABSENT, name: 'Acme AG', type: 'Company', extra: 7 },
      ],
      isVisible
    );

    expect(annotated[0]).toEqual({
      id: VISIBLE,
      name: 'Nora Vale',
      type: 'Contact',
      extra: 42,
      notInThisView: false,
    });
    expect(annotated[1].type).toBe('Company');
    expect(annotated[1].notInThisView).toBe(true);
    expect(isVisible.mock.calls.map(([id]) => id)).toEqual([VISIBLE, ABSENT]);
  });

  it('does not mutate the input rows', () => {
    const row = { id: ABSENT, name: 'Uma Solo' };

    annotateSearchResults([row], probe([]));

    expect(row).toEqual({ id: ABSENT, name: 'Uma Solo' });
    expect('notInThisView' in row).toBe(false);
  });
});
