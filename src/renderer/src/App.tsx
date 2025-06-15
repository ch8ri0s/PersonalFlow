import React, { useState, useEffect, createContext } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ipcRenderer } from 'electron';
import { Toaster } from 'react-hot-toast';

// i18n setup
import './i18n';
import { initializeLanguageFromSettings } from './i18n';
import { useTranslation } from './hooks/useTranslation';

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
import Reports from './pages/Reports';
import Settings from './pages/Settings';

// Components
import Sidebar from './components/Sidebar';
import { Toolbar } from './components/Toolbar/Toolbar';
import { ContextualDrawer } from './components/Drawer';
import FeedbackWidget from './components/FeedbackWidget';
import { AddContactModal } from './components/AddContactModal';
import AIAssistantPanel from './components/AIAssistant/AIAssistantPanel';

// Styles and utilities
import './styles/tailwind.css';
import './styles/MainContentAdjuster.css';

// Create a sidebar context to manage sidebar state across components
export const SidebarContext = createContext<{
  detailsSidebarOpen: boolean;
  enhancementSidebarOpen: boolean;
  aiAssistantOpen: boolean;
  setDetailsSidebarOpen: (open: boolean) => void;
  setEnhancementSidebarOpen: (open: boolean) => void;
  setAiAssistantOpen: (open: boolean) => void;
}>({
  detailsSidebarOpen: false,
  enhancementSidebarOpen: false,
  aiAssistantOpen: false,
  setDetailsSidebarOpen: () => {},
  setEnhancementSidebarOpen: () => {},
  setAiAssistantOpen: () => {},
});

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
  const location = useLocation();
  const { tNavigation, tTooltips } = useTranslation();
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [themeMode, setThemeMode] = useState<'light' | 'dark' | 'system'>(propThemeMode || 'system');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [detailsSidebarOpen, setDetailsSidebarOpen] = useState(false);
  const [enhancementSidebarOpen, setEnhancementSidebarOpen] = useState(false);
  const [aiAssistantOpen, setAiAssistantOpen] = useState(false);
  const [aiAssistantWidth, setAiAssistantWidth] = useState(384); // Default width
  const [showGlobalAddModal, setShowGlobalAddModal] = useState(false);
  const [submittingContact, setSubmittingContact] = useState(false);
  const [selectedData, setSelectedData] = useState<any>(null);
  
  // Check if current page is contact details page
  const isContactDetailPage = location.pathname.startsWith('/contacts/') && 
                             !location.pathname.includes('/edit') && 
                             !location.pathname.includes('/new');
  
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

  // Toggle AI Assistant Panel
  const toggleAiAssistant = () => {
    setAiAssistantOpen(!aiAssistantOpen);
  };

  // Get current page for AI Assistant context
  const getCurrentPage = () => {
    const path = location.pathname;
    if (path === '/') return 'dashboard';
    if (path.startsWith('/contacts')) return 'contacts';
    if (path.startsWith('/organizations')) return 'companies';
    if (path.startsWith('/settings')) return 'settings';
    return 'dashboard';
  };

  // Update CSS variable when AI assistant width changes
  React.useEffect(() => {
    if (aiAssistantOpen) {
      document.documentElement.style.setProperty('--ai-panel-width', `${aiAssistantWidth}px`);
    } else {
      document.documentElement.style.removeProperty('--ai-panel-width');
    }
  }, [aiAssistantWidth, aiAssistantOpen]);
  
  // Handle global add contact modal
  const handleAddContact = async (form: any) => {
    setSubmittingContact(true);
    try {
      const api = window.api as any;
      if (!api || typeof api.createContact !== 'function') {
        throw new Error('Contact API not available - application may still be initializing');
      }
      
      const newContact = {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        email: form.emails[0] || null,
        emails: form.emails,
        description: form.description || null,
        company: form.company || null,
        phone: form.phones[0] || null,
        phones: form.phones,
        linkedin: form.linkedin_link || null,
        created_at: Date.now(),
        updated_at: Date.now(),
      };
      
      const result = await api.createContact(newContact);
      
      if (!result || result.error || !result.success) {
        throw new Error(result?.error?.message || result?.message || 'Failed to create contact');
      }
      
      // Close modal
      setShowGlobalAddModal(false);
      
      // Optionally trigger a refresh or navigate to contacts
      // For now, we'll just close the modal
    } catch (error: any) {
      console.error('Error creating contact:', error);
      // Keep the modal open so the user can try again
      throw error; // Re-throw to let the modal handle the error display
    } finally {
      setSubmittingContact(false);
    }
  };
  
  // Update body classes based on sidebar state - only on contact detail page
  useEffect(() => {
    if (isContactDetailPage) {
      document.body.classList.add('contact-details-page');
      document.body.classList.toggle('enhancement-sidebar-open', enhancementSidebarOpen);
    } else {
      document.body.classList.remove(
        'contact-details-page', 
        'enhancement-sidebar-open'
      );
    }
    
    return () => {
      document.body.classList.remove(
        'contact-details-page', 
        'enhancement-sidebar-open'
      );
    };
  }, [isContactDetailPage, enhancementSidebarOpen]);
  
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
    title = tNavigation('dashboard');
    infoTooltip = tTooltips('dashboard');
  } else if (location.pathname.startsWith('/contacts')) {
    title = tNavigation('contacts');
    infoTooltip = tTooltips('contacts');
  } else if (location.pathname.startsWith('/organizations')) {
    title = tNavigation('companies');
    infoTooltip = tTooltips('companies');
  } else if (location.pathname.startsWith('/tasks')) {
    title = tNavigation('tasks');
    infoTooltip = tTooltips('tasks');
  } else if (location.pathname.startsWith('/timeline')) {
    title = tNavigation('timeline');
    infoTooltip = tTooltips('timeline');
  } else if (location.pathname.startsWith('/reminders')) {
    title = tNavigation('reminders');
    infoTooltip = tTooltips('reminders');
  } else if (location.pathname.startsWith('/reports')) {
    title = tNavigation('reports');
    infoTooltip = tTooltips('reports');
  } else if (location.pathname.startsWith('/settings')) {
    title = tNavigation('settings');
    infoTooltip = tTooltips('settings');
  }

  // Sidebar context value
  const sidebarContextValue = {
    detailsSidebarOpen,
    enhancementSidebarOpen,
    aiAssistantOpen,
    setDetailsSidebarOpen,
    setEnhancementSidebarOpen,
    setAiAssistantOpen
  };
  
  return (
    <SidebarContext.Provider value={sidebarContextValue}>
      <div className={`flex h-screen w-screen bg-white ${isDarkMode ? 'dark' : ''} ${
        isContactDetailPage && enhancementSidebarOpen ? 'contact-details-page enhancement-sidebar-open' : 
        isContactDetailPage ? 'contact-details-page' : ''
      } ${aiAssistantOpen ? 'ai-assistant-open' : ''}`}>
        <Sidebar
          collapsed={sidebarCollapsed}
          currentPath={location.pathname}
          onCollapse={toggleSidebar}
        />
        
        <div className="flex flex-1 flex-col overflow-hidden bg-white dark:bg-gray-900 toolbar-container">
          <Toolbar
            darkMode={isDarkMode}
            themeMode={themeMode}
            setThemeMode={setThemeMode}
            onToggleSidebar={toggleSidebar}
            title={title}
            infoTooltip={infoTooltip}
            showSidebarOpenIcon={sidebarCollapsed}
            onSidebarOpen={toggleSidebar}
            onNewContact={() => setShowGlobalAddModal(true)}
            onToggleAiAssistant={toggleAiAssistant}
            aiAssistantOpen={aiAssistantOpen}
          />
          
          <main className="flex-1 overflow-auto p-4 bg-white dark:bg-gray-900 dark:text-white main-content-wrapper">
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
        
        {/* AI Assistant Panel */}
        <AIAssistantPanel
          isOpen={aiAssistantOpen}
          onClose={() => setAiAssistantOpen(false)}
          currentPage={getCurrentPage()}
          selectedData={selectedData}
          onWidthChange={setAiAssistantWidth}
        />
        
        {/* Feedback Widget */}
        <FeedbackWidget />
        
        {/* Global Add Contact Modal */}
        <AddContactModal
          open={showGlobalAddModal}
          onOpenChange={setShowGlobalAddModal}
          onSubmit={handleAddContact}
          loading={submittingContact}
        />
      </div>
    </SidebarContext.Provider>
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
  
  // Initialize i18n from settings
  useEffect(() => {
    initializeLanguageFromSettings();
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
          path="/reports" 
          element={
            <AppLayout themeMode={themeMode} setThemeMode={setThemeMode}>
              <Reports />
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