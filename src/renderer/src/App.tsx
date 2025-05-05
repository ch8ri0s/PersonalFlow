import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ipcRenderer } from 'electron';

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
import { Toolbar } from './components/Toolbar';
import { ContextualDrawer } from './components/Drawer';

// Styles and utilities
import './styles/tailwind.css';

/**
 * Main application layout component
 */
const AppLayout: React.FC<{ 
  children: React.ReactNode;
  darkMode?: boolean;
  setDarkMode?: React.Dispatch<React.SetStateAction<boolean>>;
}> = ({ 
  children,
  darkMode: propDarkMode,
  setDarkMode: propSetDarkMode
}) => {
  const [localDarkMode, setLocalDarkMode] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const location = useLocation();
  
  // Use either prop darkMode or local state
  const darkMode = propDarkMode !== undefined ? propDarkMode : localDarkMode;
  const setDarkMode = propSetDarkMode || setLocalDarkMode;
  
  // Toggle dark mode
  const toggleDarkMode = () => {
    setDarkMode(!darkMode);
    document.documentElement.classList.toggle('dark', !darkMode);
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
  
  // Check system preference for dark mode on load
  useEffect(() => {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    setDarkMode(prefersDark);
    document.documentElement.classList.toggle('dark', prefersDark);
    
    // Automatically collapse sidebar on small screens
    const handleResize = () => {
      if (window.innerWidth < 768) {
        setSidebarCollapsed(true);
      }
    };
    
    handleResize();
    window.addEventListener('resize', handleResize);
    
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, []);
  
  return (
    <div className={`flex h-screen w-screen bg-background ${darkMode ? 'dark' : ''}`}>
      <Sidebar
        collapsed={sidebarCollapsed}
        currentPath={location.pathname}
        username="John Doe"
        darkMode={darkMode}
        onToggleDarkMode={toggleDarkMode}
      />
      
      <div className="flex flex-1 flex-col overflow-hidden">
        <Toolbar
          darkMode={darkMode}
          onToggleDarkMode={toggleDarkMode}
          onToggleSidebar={toggleSidebar}
        />
        
        <main className="flex-1 overflow-auto p-4">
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
  const [darkMode, setDarkMode] = useState(false);
  
  // Initialize dark mode from system preference
  useEffect(() => {
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    setDarkMode(prefersDark);
  }, []);
  
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      
      {/* Wrap all routes with AppLayout */}
      <Route 
        path="/dashboard" 
        element={
          <AppLayout darkMode={darkMode} setDarkMode={setDarkMode}>
            <Dashboard />
          </AppLayout>
        } 
      />
      <Route 
        path="/contacts" 
        element={
          <AppLayout darkMode={darkMode} setDarkMode={setDarkMode}>
            <Contacts />
          </AppLayout>
        } 
      />
      <Route 
        path="/contacts/new" 
        element={
          <AppLayout darkMode={darkMode} setDarkMode={setDarkMode}>
            <CreateContact />
          </AppLayout>
        } 
      />
      <Route 
        path="/contacts/:id" 
        element={
          <AppLayout darkMode={darkMode} setDarkMode={setDarkMode}>
            <ContactDetail />
          </AppLayout>
        } 
      />
      <Route 
        path="/contacts/:id/edit" 
        element={
          <AppLayout darkMode={darkMode} setDarkMode={setDarkMode}>
            <EditContact />
          </AppLayout>
        } 
      />
      <Route 
        path="/tasks" 
        element={
          <AppLayout darkMode={darkMode} setDarkMode={setDarkMode}>
            <Tasks />
          </AppLayout>
        } 
      />
      <Route 
        path="/timeline" 
        element={
          <AppLayout darkMode={darkMode} setDarkMode={setDarkMode}>
            <Timeline />
          </AppLayout>
        } 
      />
      <Route 
        path="/organizations" 
        element={
          <AppLayout darkMode={darkMode} setDarkMode={setDarkMode}>
            <Organizations />
          </AppLayout>
        } 
      />
      <Route 
        path="/reminders" 
        element={
          <AppLayout darkMode={darkMode} setDarkMode={setDarkMode}>
            <Reminders />
          </AppLayout>
        } 
      />
      <Route 
        path="/settings" 
        element={
          <AppLayout>
            <Settings darkMode={darkMode} setDarkMode={setDarkMode} />
          </AppLayout>
        } 
      />
    </Routes>
  );
};

export default App;
