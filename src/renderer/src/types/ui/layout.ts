// SPDX-License-Identifier: EUPL-1.2
/**
 * UI Layout Types
 *
 * Types specific to layout components like the header.
 * These types are not shared with the backend.
 */

// =============================================================================
// Header Types
// =============================================================================

/**
 * Props for Header component
 */
export interface HeaderProps {
  darkMode: boolean;
  toggleDarkMode: () => void;
  toggleSidebar: () => void;
  dataTestId?: string;
}
