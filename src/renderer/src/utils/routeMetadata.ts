// SPDX-License-Identifier: EUPL-1.2
/**
 * Route metadata utilities for AppLayout
 * Centralizes page routing logic and title/tooltip management
 */

export interface RouteMetadata {
  title: string;
  tooltip: string;
  sidebarVariant: 'contacts' | 'companies' | 'network' | 'settings' | 'default';
  currentPage: string;
}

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
 * Check if current pathname is companies page
 */
export function isCompaniesPage(pathname: string): boolean {
  return (
    pathname.startsWith('/companies') || pathname.startsWith('/organizations')
  );
}

/**
 * Get sidebar variant based on pathname
 */
export function getSidebarVariant(
  pathname: string,
  isCompaniesPageFlag: boolean
): 'contacts' | 'companies' | 'network' | 'settings' | 'default' {
  if (isCompaniesPageFlag) return 'companies';
  if (pathname.startsWith('/contacts')) return 'contacts';
  if (pathname.startsWith('/network')) return 'network';
  if (pathname.startsWith('/settings')) return 'settings';
  return 'default';
}

/**
 * Get current page identifier for AI Assistant context
 */
export function getCurrentPage(
  pathname: string,
  isContactDetailPageFlag: boolean,
  isCompaniesPageFlag: boolean
): string {
  if (pathname === '/') return 'dashboard';
  if (pathname === '/contacts') return 'contacts';
  if (isContactDetailPageFlag) return 'contact-detail';
  if (pathname.startsWith('/contacts')) return 'contacts';
  if (isCompaniesPageFlag) return 'companies';
  if (pathname.startsWith('/network')) return 'network';
  if (pathname.startsWith('/settings')) return 'settings';
  return 'dashboard';
}

/**
 * Get page title and tooltip based on route
 */
export function getPageMetadata(
  pathname: string,
  tNavigation: (key: string) => string,
  tTooltips: (key: string) => string
): { title: string; tooltip: string } {
  if (pathname.startsWith('/dashboard')) {
    return {
      title: tNavigation('dashboard'),
      tooltip: tTooltips('dashboard'),
    };
  }

  if (pathname.startsWith('/contacts')) {
    return {
      title: tNavigation('contacts'),
      tooltip: tTooltips('contacts'),
    };
  }

  if (pathname.startsWith('/organizations')) {
    return {
      title: tNavigation('companies'),
      tooltip: tTooltips('companies'),
    };
  }

  if (pathname.startsWith('/settings')) {
    return {
      title: tNavigation('settings'),
      tooltip: tTooltips('settings'),
    };
  }

  return { title: '', tooltip: '' };
}
