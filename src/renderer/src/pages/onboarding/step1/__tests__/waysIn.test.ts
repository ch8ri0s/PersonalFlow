// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 1's way-in list (Story 93.3): platform and AD-31 filtering.
 */
import { describe, it, expect } from 'vitest';
import { HIDDEN_SOURCES } from '../../../../../../shared/hiddenSources';
import { WAYS_IN, visibleWaysIn, type WayIn } from '../waysIn';

const ids = (ways: readonly WayIn[]) => ways.map((way) => way.id);

describe('visibleWaysIn', () => {
  it('offers Apple Contacts, Import a file, Create a contact on macOS, in that order', () => {
    expect(ids(visibleWaysIn({ mac: true }))).toEqual([
      'appleContacts',
      'importFile',
      'createContact',
    ]);
  });

  it('leaves the Apple way out (absent, not disabled) elsewhere', () => {
    expect(ids(visibleWaysIn({ mac: false }))).toEqual([
      'importFile',
      'createContact',
    ]);
  });

  it('drops a way whose source is hidden, through isHiddenSource', () => {
    const ways: WayIn[] = [
      { id: 'importFile', source: HIDDEN_SOURCES[0], macOnly: false },
      { id: 'createContact', source: 'manual', macOnly: false },
    ];
    expect(ids(visibleWaysIn({ mac: true, ways }))).toEqual(['createContact']);
  });

  it('lists no way that depends on a hidden source', () => {
    const hidden: readonly string[] = HIDDEN_SOURCES;
    expect(WAYS_IN.filter((way) => hidden.includes(way.source))).toEqual([]);
  });

  it('names the Apple way by its plugin name', () => {
    expect(WAYS_IN.find((way) => way.id === 'appleContacts')?.source).toBe(
      'apple-contacts'
    );
  });
});
