// SPDX-License-Identifier: EUPL-1.2
/**
 * navLinkTestId (Story 87.2): the nav link's stable test id is
 * `sidebar-nav-link-<first path segment>`, the same in every sidebar state.
 * `/` belongs to Dashboard (Story 87.3).
 */
import { describe, it, expect } from 'vitest';
import { isNavItemActive, navLinkTestId, navSegment } from '../navShared';

describe('navSegment', () => {
  it.each<[string, string]>([
    ['/contacts', 'contacts'],
    ['/contacts/42', 'contacts'],
    ['/recheck-queue', 'recheck-queue'],
    ['/network', 'network'],
    ['/', 'dashboard'],
    ['', ''],
  ])('%s → %s', (path, expected) => {
    expect(navSegment(path)).toBe(expected);
  });
});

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

  it('names / after Dashboard, the page it renders', () => {
    expect(navLinkTestId('/')).toBe('sidebar-nav-link-dashboard');
    expect(navLinkTestId('/dashboard')).toBe('sidebar-nav-link-dashboard');
  });

  it('falls back to an empty segment for the empty path', () => {
    expect(navLinkTestId('')).toBe('sidebar-nav-link-');
  });
});

describe('isNavItemActive', () => {
  it.each<[string, string | null, boolean]>([
    ['/contacts', '/contacts', true],
    ['/contacts', '/companies', false],
    ['/contacts', null, false],
    ['/contacts', '/contacts-archive', false],
    ['/settings/profile', '/settings', true],
    ['/dashboard', '/dashboard', true],
    ['/', '/dashboard', true],
    ['', null, false],
  ])('%s with %s → %s', (itemPath, activeNavRoute, expected) => {
    expect(isNavItemActive(itemPath, activeNavRoute)).toBe(expected);
  });
});
