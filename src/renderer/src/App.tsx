import React, { useState, useEffect, createContext } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router';
import Dashboard from './pages/Dashboard';
import Contacts from './pages/Contacts';
import Companies from './pages/Companies';
import Reminders from './pages/Reminders';
import Settings from './pages/Settings';
import { NotFound } from './pages/NotFound';
import { NewContact } from './pages/NewContact';
import { EditContactWrapper } from './components/EditContactWrapper';

// i18n setup
import './i18n';
import { initializeLanguageFromSettings } from './i18n';
import { useTranslation } from './hooks/useTranslation';
import { logger } from './utils/logger';
import { 
  sanitizeContactForLog, 
  sanitizeFormDataForLog 
} from '../../utils/piiSanitizer';

// Pages
import ContactDetail from './pages/ContactDetail';

// Components
import Sidebar from './components/Sidebar';
import { Toolbar } from './components/Toolbar/Toolbar';
import { ContextualDrawer } from './components/Drawer';
import FeedbackWidget from './components/FeedbackWidget';
import { AddContactModal } from './components/AddContactModal';
import AIAssistantPanel from './components/AIAssistant/AIAssistantPanel';
import CompanyIntelligencePanel from './components/CompanyIntelligence/CompanyIntelligencePanel';

// Styles and utilities
import './styles/tailwind.css';
import './styles/MainContentAdjuster.css';

// Create a sidebar context to manage sidebar state across components
export const SidebarContext = createContext<{
  detailsSidebarOpen: boolean;
  enhancementSidebarOpen: boolean;
  aiSidebarOpen: boolean;
  aiAssistantOpen: boolean;
  setDetailsSidebarOpen: (open: boolean) => void;
  setEnhancementSidebarOpen: (open: boolean) => void;
  setAiSidebarOpen: (open: boolean) => void;
  setAiAssistantOpen: (open: boolean) => void;
}>({
  detailsSidebarOpen: false,
  enhancementSidebarOpen: false,
  aiSidebarOpen: false,
  aiAssistantOpen: false,
  setDetailsSidebarOpen: () => {},
  setEnhancementSidebarOpen: () => {},
  setAiSidebarOpen: () => {},
  setAiAssistantOpen: () => {},
});

/**
 * Main application layout component
 */
const AppLayout: React.FC<{ 
  children: React.ReactNode;
  themeMode?: 'light' | 'dark' | 'system';
  setThemeMode?: React.Dispatch<React.SetStateAction<'light' | 'dark' | 'system'>>;
  selectedData?: any;
  setSelectedData?: (data: any) => void;
}> = ({ 
  children,
  themeMode: propThemeMode,
  setThemeMode: propSetThemeMode,
  selectedData,
  setSelectedData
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
  const [aiSidebarOpen, setAiSidebarOpen] = useState(false);
  const [aiAssistantOpen, setAiAssistantOpen] = useState(false);
  const [aiAssistantWidth, setAiAssistantWidth] = useState(384); // Default width
  const [showGlobalAddModal, setShowGlobalAddModal] = useState(false);
  const [submittingContact, setSubmittingContact] = useState(false);
  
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
    if (path === '/contacts') return 'contacts';
    if (path.startsWith('/contacts/') && !path.includes('/edit') && !path.includes('/new')) return 'contact-detail';
    if (path.startsWith('/contacts')) return 'contacts';
    if (path.startsWith('/companies') || path.startsWith('/organizations')) return 'companies';
    if (path.startsWith('/reminders')) return 'reminders';
    if (path.startsWith('/reports')) return 'reports';
    if (path.startsWith('/settings')) return 'settings';
    return 'dashboard';
  };

  // Check if current page is companies page
  const isCompaniesPage = location.pathname.startsWith('/companies') || location.pathname.startsWith('/organizations');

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
      
      // Add debugging to see what API methods are available
      logger.debug('Available window.api methods:', { 
        methods: api ? Object.keys(api) : 'window.api is null/undefined',
        createContactAvailable: !!(api && typeof api.createContact === 'function')
      });
      
      if (!api) {
        throw new Error('Window API not available - electron context not ready');
      }
      
      if (typeof api.createContact !== 'function') {
        logger.error('createContact method not found on API', { availableMethods: Object.keys(api) });
        throw new Error('createContact API method not available');
      }
      
      // Create basic contact first
      const newContact = {
        first_name: form.first_name.trim(),
        last_name: form.last_name.trim(),
        email: (form.emails && form.emails.length > 0) ? form.emails[0] : null, // Primary email for backward compatibility
        notes: form.notes || null,
        company: form.company || null,
        phone: (form.phones && form.phones.length > 0) ? form.phones[0] : null, // Primary phone for backward compatibility
        linkedin: form.linkedin_link || null,
      };
      
      const sanitizedContact = sanitizeContactForLog(newContact);
      const sanitizedForm = sanitizeFormDataForLog(form);
      
      logger.debug('Creating contact with data:', { 
        contact: sanitizedContact,
        formData: sanitizedForm
      });
      const result = await api.createContact(newContact);
      logger.debug('Contact creation result:', { 
        success: result?.success,
        hasId: !!(result?.data?.id),
        error: result?.error?.message || result?.message
      });
      
      if (!result || result.error || !result.success) {
        throw new Error(result?.error?.message || result?.message || 'Failed to create contact');
      }
      
      const contactId = result.data?.id;
      if (!contactId) {
        throw new Error('No contact ID returned from creation');
      }
      
      try {
        // Add all emails as contact methods
        if (form.emails && form.emails.length > 0) {
          for (let i = 0; i < form.emails.length; i++) {
            const email = form.emails[i];
            await window.api.invoke('contact:addContactMethod', contactId, {
              method_type: 'email',
              subtype: 'work',
              value: email,
              is_primary: i === 0 // First email is primary
            });
          }
        }
        
        // Add all phones as contact methods
        if (form.phones && form.phones.length > 0) {
          for (let i = 0; i < form.phones.length; i++) {
            const phone = form.phones[i];
            await window.api.invoke('contact:addContactMethod', contactId, {
              method_type: 'phone',
              subtype: 'work',
              value: phone,
              is_primary: i === 0 // First phone is primary
            });
          }
        }
        
        // Add all meeting IDs as contact methods
        if (form.meeting_ids && form.meeting_ids.length > 0) {
          for (let i = 0; i < form.meeting_ids.length; i++) {
            const meeting = form.meeting_ids[i];
            await window.api.invoke('contact:addContactMethod', contactId, {
              method_type: 'meeting',
              subtype: meeting.platform,
              value: meeting.meeting_id,
              is_primary: i === 0 // First meeting is primary
            });
          }
        }
        
        logger.debug('Successfully added all contact methods for contact:', { contactId });
      } catch (methodError) {
        logger.error('Error adding contact methods during creation:', { contactId, methodError });
        // Don't fail the entire creation if contact methods fail
        // The basic contact was still created successfully
      }
      
      // Close modal
      setShowGlobalAddModal(false);
      
      // Optionally trigger a refresh or navigate to contacts
      // For now, we'll just close the modal
    } catch (error: any) {
      logger.error('Error creating contact:', { error });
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
  } else if (location.pathname.startsWith('/settings')) {
    title = tNavigation('settings');
    infoTooltip = tTooltips('settings');
  }

  // Sidebar context value
  const sidebarContextValue = {
    detailsSidebarOpen,
    enhancementSidebarOpen,
    aiSidebarOpen,
    aiAssistantOpen,
    setDetailsSidebarOpen,
    setEnhancementSidebarOpen,
    setAiSidebarOpen,
    setAiAssistantOpen
  };
  
  return (
    <SidebarContext.Provider value={sidebarContextValue}>
      <div className={`flex h-screen w-screen bg-background ${
        isContactDetailPage && enhancementSidebarOpen ? 'contact-details-page enhancement-sidebar-open' : 
        isContactDetailPage ? 'contact-details-page' : ''
      } ${aiAssistantOpen ? 'ai-assistant-open' : ''}`}>
        <Sidebar
          collapsed={sidebarCollapsed}
          currentPath={location.pathname}
          onCollapse={toggleSidebar}
        />
        
        <div className="flex flex-1 flex-col overflow-hidden bg-background toolbar-container">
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
          
          <main className="flex-1 overflow-auto p-4 bg-background text-foreground main-content-wrapper">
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
        
        {/* AI Assistant Panel or Company Intelligence Panel */}
        {isCompaniesPage ? (
          <CompanyIntelligencePanel
            isOpen={aiAssistantOpen}
            onClose={() => setAiAssistantOpen(false)}
            onWidthChange={setAiAssistantWidth}
          />
        ) : (
          <AIAssistantPanel
            isOpen={aiAssistantOpen}
            onClose={() => setAiAssistantOpen(false)}
            currentPage={getCurrentPage()}
            selectedData={selectedData}
            onWidthChange={setAiAssistantWidth}
          />
        )}
        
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
  const [selectedData, setSelectedData] = useState<any>(null);
  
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
    <div className="App">
      <Routes>
        <Route path="/" element={
          <AppLayout themeMode={themeMode} setThemeMode={setThemeMode} selectedData={selectedData} setSelectedData={setSelectedData}>
            <Dashboard />
          </AppLayout>
        } />
        <Route path="/dashboard" element={
          <AppLayout themeMode={themeMode} setThemeMode={setThemeMode} selectedData={selectedData} setSelectedData={setSelectedData}>
            <Dashboard />
          </AppLayout>
        } />
        <Route path="/contacts" element={
          <AppLayout themeMode={themeMode} setThemeMode={setThemeMode} selectedData={selectedData} setSelectedData={setSelectedData}>
            <Contacts />
          </AppLayout>
        } />
        <Route path="/contacts/new" element={
          <AppLayout themeMode={themeMode} setThemeMode={setThemeMode} selectedData={selectedData} setSelectedData={setSelectedData}>
            <NewContact />
          </AppLayout>
        } />
        <Route path="/contacts/:id" element={
          <AppLayout themeMode={themeMode} setThemeMode={setThemeMode} selectedData={selectedData} setSelectedData={setSelectedData}>
            <ContactDetail setSelectedData={setSelectedData} />
          </AppLayout>
        } />
        <Route path="/contacts/edit/:id" element={
          <AppLayout themeMode={themeMode} setThemeMode={setThemeMode} selectedData={selectedData} setSelectedData={setSelectedData}>
            <EditContactWrapper />
          </AppLayout>
        } />
        <Route path="/companies" element={
          <AppLayout themeMode={themeMode} setThemeMode={setThemeMode} selectedData={selectedData} setSelectedData={setSelectedData}>
            <Companies />
          </AppLayout>
        } />
        <Route path="/organizations" element={<Navigate to="/companies" replace />} />
        <Route path="/reminders" element={
          <AppLayout themeMode={themeMode} setThemeMode={setThemeMode} selectedData={selectedData} setSelectedData={setSelectedData}>
            <Reminders />
          </AppLayout>
        } />
        <Route path="/settings" element={
          <AppLayout themeMode={themeMode} setThemeMode={setThemeMode} selectedData={selectedData} setSelectedData={setSelectedData}>
            <Settings themeMode={themeMode} setThemeMode={setThemeMode} />
          </AppLayout>
        } />
        <Route path="*" element={
          <AppLayout themeMode={themeMode} setThemeMode={setThemeMode} selectedData={selectedData} setSelectedData={setSelectedData}>
            <NotFound />
          </AppLayout>
        } />
      </Routes>
    </div>
  );
};

export default App;