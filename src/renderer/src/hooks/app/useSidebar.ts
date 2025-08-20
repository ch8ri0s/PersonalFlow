import { useState, useEffect } from 'react';

export type SidebarDensity = 'compact' | 'spacious';

export const useSidebar = () => {
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarDensity, setSidebarDensity] = useState<SidebarDensity>(
    typeof window !== 'undefined' && window.innerWidth < 1024
      ? 'compact'
      : 'spacious'
  );

  // Toggle sidebar collapse state
  const toggleSidebar = () => {
    setSidebarCollapsed(!sidebarCollapsed);
  };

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
  }, []);

  return {
    sidebarCollapsed,
    sidebarDensity,
    toggleSidebar,
    setSidebarCollapsed,
    setSidebarDensity,
  };
};
