// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 89.1 — the AD-31 hidden-sources list and its predicates.
 */
import { describe, it, expect } from 'vitest';
import {
  HIDDEN_SOURCES,
  OAUTH_CALLBACK_SERVER_SOURCES,
  areAllHidden,
  isHiddenSource,
  shouldStartOAuthCallbackServer,
} from '../../../src/shared/hiddenSources';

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

  it('keeps the OAuth callback server off: every source it serves is hidden', () => {
    expect(OAUTH_CALLBACK_SERVER_SOURCES).toEqual([
      'gmail',
      'calendar',
      'linkedin',
    ]);
    expect(shouldStartOAuthCallbackServer()).toBe(false);
  });
});
