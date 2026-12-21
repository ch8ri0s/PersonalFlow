// SPDX-License-Identifier: EUPL-1.2
/**
 * Route metadata utilities for the app shell
 * Centralizes the pathname checks the shell's panels use
 */

/**
 * Check if current pathname is a contact detail page
 */
export function isContactDetailPage(pathname: string): boolean {
  return (
    pathname.startsWith('/contacts/') &&
    !pathname.includes('/edit') &&
    !pathname.includes('/new')
  );
}

/**
 * Extract the contact entity id from a contact-detail pathname
 * (`/contacts/:id`). Returns undefined for non-detail routes.
 *
 * Epic 38 close-out (Story 38.5 AC #3): the Classic layout previously read
 * `uiStore.selectedEntityId`, which no component ever sets on the
 * contact-detail route — the chat panel's enrichment targeting was
 * inert. The route param is the source of truth.
 */
export function getContactDetailId(pathname: string): string | undefined {
  if (!isContactDetailPage(pathname)) return undefined;
  const match = /^\/contacts\/([^/]+)/.exec(pathname);
  return match?.[1];
}

/**
 * Check if current pathname is companies page
 */
export function isCompaniesPage(pathname: string): boolean {
  return (
    pathname.startsWith('/companies') || pathname.startsWith('/organizations')
  );
}

/**
 * The nav route a path belongs to: `'/'` plus its first segment
 * (`/contacts/42` → `/contacts`). The index route `/` renders Dashboard, so
 * it belongs to `/dashboard` (Story 87.3, AR12); `''` has none (`null`).
 *
 * Story 86.4 (AD-112): the shell's `activeNavRoute` and the sidebar's
 * "is this item current" match both go through this, segment by segment.
 */
export function getNavRoute(path: string): string | null {
  if (path === '/') return '/dashboard';
  const firstSegment = path.split('/')[1];
  return firstSegment ? `/${firstSegment}` : null;
}
