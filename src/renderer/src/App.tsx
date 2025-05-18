import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ipcRenderer } from 'electron';
import { Toaster } from 'react-hot-toast';

// Pages
import Dashboard from './pages/Dashboard';
import Contacts from './pages/Contacts';
import ContactDetail from './pages/ContactDetail';
import CreateContact from './pages/CreateContact';
import EditContact from './pages/EditContact';
import Tasks from './pages/Tasks';
import Timeline from './pages/Timeline';
import Organizations from './pages/Organizations';
import Reminders from './pages/Reminders';
import Settings from './pages/Settings';

// Components
import Sidebar from './components/Sidebar';
import { Toolbar } from './components/Toolbar/Toolbar';
import { ContextualDrawer } from './components/Drawer';

// Styles and utilities
import './styles/tailwind.css';

/**
 * Main application layout component
 */
const AppLayout: React.FC<{ 
  children: React.ReactNode;
  themeMode?: 'light' | 'dark' | 'system';
  setThemeMode?: React.Dispatch<React.SetStateAction<'light' | 'dark' | 'system'>>;
}> = ({ 
  children,
  themeMode: propThemeMode,
  setThemeMode: propSetThemeMode
}) => {
  const [localThemeMode, setLocalThemeMode] = useState<'light' | 'dark' | 'system'>('system');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const location = useLocation();
  
  // Use either prop themeMode or local state
  const themeMode = propThemeMode !== undefined ? propThemeMode : localThemeMode;
  const setThemeMode = propSetThemeMode || setLocalThemeMode;

  // Compute actual dark mode based on theme setting
  const [isDarkMode, setIsDarkMode] = useState(false);
  
  // Apply theme changes
  const applyTheme = () => {
    if (themeMode === 'system') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
      document.documentElement.classList.toggle('dark', prefersDark);
      setIsDarkMode(prefersDark);
    } else {
      const isDark = themeMode === 'dark';
      document.documentElement.classList.toggle('dark', isDark);
      setIsDarkMode(isDark);
    }
  };
  
  // Toggle sidebar collapse state
  const toggleSidebar = () => {
    setSidebarCollapsed(!sidebarCollapsed);
  };
  
  // Toggle drawer
  const toggleDrawer = (entityId?: string) => {
    if (entityId) {
      setSelectedEntityId(entityId);
      setDrawerOpen(true);
    } else {
      setDrawerOpen(!drawerOpen);
    }
  };
  
  // Handle theme changes and system preference changes
  useEffect(() => {
    // Apply the theme
    applyTheme();
    
    // Set up listener for system preference changes
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleChange = () => {
      if (themeMode === 'system') {
        applyTheme();
      }
    };
    
    mediaQuery.addEventListener('change', handleChange);
    
    // Automatically collapse sidebar on small screens
    const handleResize = () => {
      if (window.innerWidth < 768) {
        setSidebarCollapsed(true);
      }
    };
    
    handleResize();
    window.addEventListener('resize', handleResize);
    
    return () => {
      mediaQuery.removeEventListener('change', handleChange);
      window.removeEventListener('resize', handleResize);
    };
  }, [themeMode]);
  
  
  // Determine page title and infoTooltip based on route
  let title = '';
  let infoTooltip = '';
  if (location.pathname.startsWith('/dashboard')) {
    title = 'Dashboard';
    infoTooltip = 'Your high-level overview and quick stats';
  } else if (location.pathname.startsWith('/contacts')) {
    title = 'Contacts';
    infoTooltip = 'Every person record in your workspace in one place';
  } else if (location.pathname.startsWith('/organizations')) {
    title = 'Companies';
    infoTooltip = 'All organizations and companies you track';
  } else if (location.pathname.startsWith('/tasks')) {
    title = 'Tasks';
    infoTooltip = 'Your to-dos and follow-ups';
  } else if (location.pathname.startsWith('/timeline')) {
    title = 'Timeline';
    infoTooltip = 'Chronological view of all interactions';
  } else if (location.pathname.startsWith('/reminders')) {
    title = 'Reminders';
    infoTooltip = 'Scheduled follow-ups and reminders';
  } else if (location.pathname.startsWith('/settings')) {
    title = 'Settings';
    infoTooltip = 'Manage your preferences and integrations';
  }
  
  return (
    <div className={`flex h-screen w-screen bg-white ${isDarkMode ? 'dark' : ''}`}>
      <Sidebar
        collapsed={sidebarCollapsed}
        currentPath={location.pathname}
        onCollapse={toggleSidebar}
        darkMode={isDarkMode}
      />
      
      <div className="flex flex-1 flex-col overflow-hidden bg-white dark:bg-gray-900">
        <Toolbar
          darkMode={isDarkMode}
          themeMode={themeMode}
          setThemeMode={setThemeMode}
          onToggleSidebar={toggleSidebar}
          title={title}
          infoTooltip={infoTooltip}
          showSidebarOpenIcon={sidebarCollapsed}
          onSidebarOpen={toggleSidebar}
        />
        
        <main className="flex-1 overflow-auto p-4 bg-white dark:bg-gray-900 dark:text-white">
          {children}
        </main>
      </div>
      
      {drawerOpen && (
        <ContextualDrawer
          entityId={selectedEntityId}
          entityType={location.pathname.includes('/contacts') ? 'contact' : 'organization'}
          onClose={() => setDrawerOpen(false)}
        />
      )}
    </div>
  );
};

/**
 * Main application component
 */
const App: React.FC = () => {
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'system'>('system');
  
  // Initialize theme from localStorage or system preference
  useEffect(() => {
    // Try to get saved preference from localStorage
    const savedTheme = localStorage.getItem('themeMode') as 'light' | 'dark' | 'system';
    
    if (savedTheme) {
      setThemeMode(savedTheme);
    } else {
      // If no saved preference, default to system
      setThemeMode('system');
    }
  }, []);
  
  // Save theme preference to localStorage whenever it changes
  useEffect(() => {
    localStorage.setItem('themeMode', themeMode);
  }, [themeMode]);
  
  return (
    <>
      <Toaster position="top-right" />
      <Routes>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        
        {/* Wrap all routes with AppLayout */}
        <Route 
          path="/dashboard" 
          element={
            <AppLayout themeMode={themeMode} setThemeMode={setThemeMode}>
              <Dashboard />
            </AppLayout>
          } 
        />
        <Route 
          path="/contacts" 
          element={
            <AppLayout themeMode={themeMode} setThemeMode={setThemeMode}>
              <Contacts />
            </AppLayout>
          } 
        />
        <Route 
          path="/contacts/new" 
          element={
            <AppLayout themeMode={themeMode} setThemeMode={setThemeMode}>
              <CreateContact />
            </AppLayout>
          } 
        />
        <Route 
          path="/contacts/:id" 
          element={
            <AppLayout themeMode={themeMode} setThemeMode={setThemeMode}>
              <ContactDetail />
            </AppLayout>
          } 
        />
        <Route 
          path="/contacts/:id/edit" 
          element={
            <AppLayout themeMode={themeMode} setThemeMode={setThemeMode}>
              <EditContact />
            </AppLayout>
          } 
        />
        <Route 
          path="/tasks" 
          element={
            <AppLayout themeMode={themeMode} setThemeMode={setThemeMode}>
              <Tasks />
            </AppLayout>
          } 
        />
        <Route 
          path="/timeline" 
          element={
            <AppLayout themeMode={themeMode} setThemeMode={setThemeMode}>
              <Timeline />
            </AppLayout>
          } 
        />
        <Route 
          path="/organizations" 
          element={
            <AppLayout themeMode={themeMode} setThemeMode={setThemeMode}>
              <Organizations />
            </AppLayout>
          } 
        />
        <Route 
          path="/reminders" 
          element={
            <AppLayout themeMode={themeMode} setThemeMode={setThemeMode}>
              <Reminders />
            </AppLayout>
          } 
        />
        <Route 
          path="/settings" 
          element={
            <AppLayout themeMode={themeMode} setThemeMode={setThemeMode}>
              <Settings themeMode={themeMode} setThemeMode={setThemeMode} />
            </AppLayout>
          } 
        />
      </Routes>
    </>
  );
};

export default App;
