// SPDX-License-Identifier: EUPL-1.2
/**
 * UI Layout Types
 *
 * Types specific to layout components like header, sidebar, etc.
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

// =============================================================================
// Sidebar Types
// =============================================================================

/**
 * Props for Sidebar component
 */
export interface SidebarProps {
  collapsed: boolean;
  currentPath: string;
  /**
   * The shell's `activeNavRoute` (`useShellContext`, Story 86.4): the one
   * input that decides which nav item is current. `null` marks none.
   */
  activeNavRoute: string | null;
  onCollapse: () => void;
}
