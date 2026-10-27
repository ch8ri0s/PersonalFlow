// SPDX-License-Identifier: EUPL-1.2
/**
 * navLinkTestId (Story 87.2): the nav link's stable test id is
 * `sidebar-nav-link-<first path segment>`, the same in every sidebar state.
 */
import { describe, it, expect } from 'vitest';
import { navLinkTestId } from '../navShared';

describe('navLinkTestId', () => {
  it('uses the path segment of a top-level route', () => {
    expect(navLinkTestId('/contacts')).toBe('sidebar-nav-link-contacts');
    expect(navLinkTestId('/recheck-queue')).toBe(
      'sidebar-nav-link-recheck-queue'
    );
  });

  it('uses only the first segment of a nested path', () => {
    expect(navLinkTestId('/contacts/123')).toBe('sidebar-nav-link-contacts');
  });

  it('falls back to an empty segment for /', () => {
    expect(navLinkTestId('/')).toBe('sidebar-nav-link-');
  });
});
