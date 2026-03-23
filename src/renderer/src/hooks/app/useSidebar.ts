// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect, useCallback } from 'react';

export type SidebarDensity = 'compact' | 'spacious';

const SIDEBAR_STORAGE_KEY = 'personalflow:sidebarCollapsed';

function getPersistedCollapsed(): boolean {
  try {
    const stored = localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (stored !== null) return stored === 'true';
  } catch {
    // localStorage unavailable
  }
  return false;
}

export const useSidebar = () => {
  const [sidebarCollapsed, setSidebarCollapsedRaw] = useState(
    getPersistedCollapsed
  );
  const [sidebarDensity, setSidebarDensity] = useState<SidebarDensity>(
    typeof window !== 'undefined' && window.innerWidth < 1024
      ? 'compact'
      : 'spacious'
  );

  // Persist sidebar state to localStorage
  const setSidebarCollapsed = useCallback((collapsed: boolean) => {
    setSidebarCollapsedRaw(collapsed);
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, String(collapsed));
    } catch {
      // localStorage unavailable
    }
  }, []);

  // Toggle sidebar collapse state
  const toggleSidebar = useCallback(() => {
    setSidebarCollapsed(!sidebarCollapsed);
  }, [sidebarCollapsed, setSidebarCollapsed]);

  // Handle responsive sidebar behavior
  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth < 768) {
        setSidebarCollapsed(true);
      }
      setSidebarDensity(window.innerWidth < 1024 ? 'compact' : 'spacious');
    };

    handleResize();
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [setSidebarCollapsed]);

  return {
    sidebarCollapsed,
    sidebarDensity,
    toggleSidebar,
    setSidebarCollapsed,
    setSidebarDensity,
  };
};
