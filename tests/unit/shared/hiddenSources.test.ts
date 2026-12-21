// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 89.1 — the AD-31 hidden-sources list and its predicates.
 */
import { describe, it, expect } from 'vitest';
import {
  EMAIL_TAG_WORKFLOW_SOURCES,
  HIDDEN_SOURCES,
  areAllHidden,
  isHiddenSource,
} from '../../../src/shared/hiddenSources';
import { DEFAULT_HIDDEN_SOURCES } from '../../helpers/hiddenSourcesMock';

describe('HIDDEN_SOURCES (AD-31)', () => {
  it('names exactly the four sources this release hides, by plugin name', () => {
    expect(HIDDEN_SOURCES).toEqual([
      'gmail',
      'linkedin',
      'calendar',
      'outlook',
    ]);
  });

  it.each(['gmail', 'linkedin', 'calendar', 'outlook', 'Outlook', ' GMAIL '])(
    'treats %j as hidden',
    (name) => {
      expect(isHiddenSource(name)).toBe(true);
    }
  );

  it.each(['apple-contacts', 'mac_contacts', 'csv', '', 'gmail-v2'])(
    'treats %j as visible',
    (name) => {
      expect(isHiddenSource(name)).toBe(false);
    }
  );

  it('areAllHidden is true only when every source is hidden', () => {
    expect(areAllHidden(['gmail', 'calendar'])).toBe(true);
    expect(areAllHidden(['gmail', 'apple-contacts'])).toBe(false);
  });

  it('EMAIL_TAG_WORKFLOW_SOURCES (Story 89.3) is the one list main and the Suggestions view share, all hidden today', () => {
    expect(EMAIL_TAG_WORKFLOW_SOURCES).toEqual(['gmail', 'calendar']);
    expect(areAllHidden(EMAIL_TAG_WORKFLOW_SOURCES)).toBe(true);
  });

  it('the test helper default mirrors the real list', () => {
    expect(DEFAULT_HIDDEN_SOURCES).toEqual(HIDDEN_SOURCES);
  });
});
