import React, { useEffect, Suspense, lazy } from 'react';
import { useLocation } from 'react-router';
import { useTranslation } from '../hooks/useTranslation';

// Essential components (loaded synchronously)
import Sidebar from '../components/sidebar';
import { Toolbar } from '../components/Toolbar/Toolbar';

// Heavy components (lazy loaded for better HMR) - add lazy loading delay
const ContextualDrawer = lazy(() => 
  new Promise<{ default: React.ComponentType<any> }>(resolve => 
    setTimeout(() => 
      resolve(import('../components/Drawer').then(m => ({ default: m.ContextualDrawer }))), 
      100
    )
  )
);

const FeedbackWidget = lazy(() => 
  new Promise<{ default: React.ComponentType<any> }>(resolve => 
    setTimeout(() => 
      resolve(import('../components/FeedbackWidget')), 
      150
    )
  )
);

const ContactModal = lazy(() => 
  new Promise<{ default: React.ComponentType<any> }>(resolve => 
    setTimeout(() => 
      resolve(import('../components/ContactModal').then(m => ({ default: m.ContactModal }))), 
      50
    )
  )
);

const AIAssistantPanel = lazy(() => 
  new Promise<{ default: React.ComponentType<any> }>(resolve => 
    setTimeout(() => 
      resolve(import('../components/AIAssistant').then(m => ({ default: m.AIAssistantPanel }))), 
      200
    )
  )
);

const CompanyIntelligencePanel = lazy(() => 
  new Promise<{ default: React.ComponentType<any> }>(resolve => 
    setTimeout(() => 
      resolve(import('../components/AIAssistant').then(m => ({ default: m.CompanyIntelligencePanel }))), 
      200
    )
  )
);

// Hooks
import { useTheme } from '../hooks/app/useTheme';
import { useSidebar } from '../hooks/app/useSidebar';
import { useAppState } from '../hooks/app/useAppState';

// Context
import { SidebarContext } from '../App';

// Utils
import { logger } from '../utils/logger';
import {
  sanitizeContactForLog,
  sanitizeFormDataForLog,
} from '../../../utils/piiSanitizer';

interface AppLayoutProps {
  children: React.ReactNode;
  selectedData?: any;
  setSelectedData?: (data: any) => void;
}

export const AppLayout: React.FC<AppLayoutProps> = ({
  children,
  selectedData,
  setSelectedData,
}) => {
  const location = useLocation();
  const { tNavigation, tTooltips } = useTranslation();

  // Custom hooks
  const { isDarkMode, themeMode, setThemeMode } = useTheme();
  const { sidebarCollapsed, sidebarDensity, toggleSidebar } = useSidebar();
  const {
    appState,
    toggleDrawer,
    closeDrawer,
    setDetailsSidebarOpen,
    setEnhancementSidebarOpen,
    setAiSidebarOpen,
    toggleAiAssistant,
    setAiAssistantOpen,
    setAiAssistantWidth,
    setShowGlobalAddModal,
    setSubmittingContact,
  } = useAppState();

  // Check if current page is contact details page
  const isContactDetailPage =
    location.pathname.startsWith('/contacts/') &&
    !location.pathname.includes('/edit') &&
    !location.pathname.includes('/new');

  // Check if current page is companies page
  const isCompaniesPage =
    location.pathname.startsWith('/companies') ||
    location.pathname.startsWith('/organizations');

  // Get current page for AI Assistant context
  const getCurrentPage = () => {
    const path = location.pathname;
    if (path === '/') return 'dashboard';
    if (path === '/contacts') return 'contacts';
    if (isContactDetailPage) return 'contact-detail';
    if (path.startsWith('/contacts')) return 'contacts';
    if (isCompaniesPage) return 'companies';
    if (path.startsWith('/network')) return 'network';
    if (path.startsWith('/settings')) return 'settings';
    return 'dashboard';
  };

  // Update CSS variable when AI assistant width changes
  useEffect(() => {
    if (appState.aiAssistantOpen) {
      document.documentElement.style.setProperty(
        '--ai-panel-width',
        `${appState.aiAssistantWidth}px`
      );
    } else {
      document.documentElement.style.removeProperty('--ai-panel-width');
    }
  }, [appState.aiAssistantWidth, appState.aiAssistantOpen]);

  // Update body classes based on sidebar state - only on contact detail page
  useEffect(() => {
    if (isContactDetailPage) {
      document.body.classList.add('contact-details-page');
      document.body.classList.toggle(
        'enhancement-sidebar-open',
        appState.enhancementSidebarOpen
      );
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
  }, [isContactDetailPage, appState.enhancementSidebarOpen]);

  // Handle global add contact modal
  const handleAddContact = async (formData: any) => {
    setSubmittingContact(true);
    try {
      const api = window.api as any;

      logger.debug('Available window.api methods:', {
        methods: api ? Object.keys(api) : 'window.api is null/undefined',
        createContactAvailable: !!(
          api && typeof api.createContact === 'function'
        ),
      });

      if (!api) {
        throw new Error(
          'Window API not available - electron context not ready'
        );
      }

      if (typeof api.createContact !== 'function') {
        logger.error('createContact method not found on API', {
          availableMethods: Object.keys(api),
        });
        throw new Error('createContact API method not available');
      }

      // Extract form data from workflowData structure if present
      const contactInfo = formData.workflowData?.information || formData;
      
      // Create basic contact first
      const firstName = contactInfo.firstName?.trim() || '';
      const lastName = contactInfo.lastName?.trim() || '';

      if (!firstName || !lastName) {
        logger.error('Missing required fields', { firstName, lastName, formData, contactInfo });
        throw new Error('First name and last name are required');
      }

      const newContact = {
        first_name: firstName,
        last_name: lastName,
        display_name: formData.displayName?.trim() || undefined,
        email:
          formData.emails?.find((e: any) => e.isPrimary)?.value ||
          formData.emails?.[0]?.value ||
          null,
        notes: formData.notes || null,
        company: formData.company || null,
        job_title: formData.jobTitle || null,
        phone:
          formData.phones?.find((p: any) => p.isPrimary)?.value ||
          formData.phones?.[0]?.value ||
          null,
        linkedin_url: formData.linkedinUrl || null,
        emails: formData.emails || [],
        phones: formData.phones || [],
        website: formData.website || null,
      };

      const sanitizedContact = sanitizeContactForLog(newContact);
      const sanitizedForm = sanitizeFormDataForLog(formData);

      logger.debug('Creating contact with data:', {
        contact: sanitizedContact,
        formData: sanitizedForm,
      });

      const result = await api.createContact(newContact);

      if (!result || result.error || !result.success) {
        logger.error('Contact creation failed with result:', {
          result,
          hasResult: !!result,
          hasError: !!result?.error,
          hasSuccess: !!result?.success,
          errorMessage:
            result?.error?.message || result?.message || 'No error message',
          errorDetails: result?.error,
        });
        throw new Error(
          result?.error?.message ||
            result?.message ||
            'Failed to create contact'
        );
      }

      const contactId = result.data?.id;
      if (!contactId) {
        throw new Error('No contact ID returned from creation');
      }

      logger.debug('Contact created successfully with all contact methods:', {
        contactId,
      });

      setShowGlobalAddModal(false);
    } catch (error: any) {
      logger.error('Error creating contact:', { error });
      throw error;
    } finally {
      setSubmittingContact(false);
    }
  };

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
    detailsSidebarOpen: appState.detailsSidebarOpen,
    enhancementSidebarOpen: appState.enhancementSidebarOpen,
    aiSidebarOpen: appState.aiSidebarOpen,
    aiAssistantOpen: appState.aiAssistantOpen,
    setDetailsSidebarOpen,
    setEnhancementSidebarOpen,
    setAiSidebarOpen,
    setAiAssistantOpen,
  };

  return (
    <SidebarContext.Provider value={sidebarContextValue}>
      <div
        className={`flex h-screen w-screen bg-background ${
          isContactDetailPage && appState.enhancementSidebarOpen
            ? 'contact-details-page enhancement-sidebar-open'
            : isContactDetailPage
              ? 'contact-details-page'
              : ''
        } ${appState.aiAssistantOpen ? 'ai-assistant-open' : ''}`}
      >
        <Sidebar
          collapsed={sidebarCollapsed}
          currentPath={location.pathname}
          onCollapse={toggleSidebar}
          contextVariant={
            isCompaniesPage
              ? 'companies'
              : location.pathname.startsWith('/contacts')
                ? 'contacts'
                : location.pathname.startsWith('/network')
                  ? 'network'
                  : location.pathname.startsWith('/settings')
                    ? 'settings'
                    : 'default'
          }
          density={sidebarDensity}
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
            aiAssistantOpen={appState.aiAssistantOpen}
          />

          <main className="flex-1 overflow-auto p-4 bg-background text-foreground main-content-wrapper">
            {children}
          </main>
        </div>

        {appState.drawerOpen && (
          <Suspense fallback={<div />}>
            <ContextualDrawer
              entityId={appState.selectedEntityId}
              entityType={
                location.pathname.includes('/contacts')
                  ? 'contact'
                  : 'organization'
              }
              onClose={closeDrawer}
            />
          </Suspense>
        )}

        {/* AI Assistant Panel or Company Intelligence Panel */}
        {isCompaniesPage ? (
          <Suspense fallback={<div />}>
            <CompanyIntelligencePanel
              isOpen={appState.aiAssistantOpen}
              onClose={() => setAiAssistantOpen(false)}
              onWidthChange={setAiAssistantWidth}
            />
          </Suspense>
        ) : (
          <Suspense fallback={<div />}>
            <AIAssistantPanel
              isOpen={appState.aiAssistantOpen}
              onClose={() => setAiAssistantOpen(false)}
              currentPage={getCurrentPage()}
              selectedData={selectedData}
              onWidthChange={setAiAssistantWidth}
            />
          </Suspense>
        )}

        {/* Feedback Widget */}
        <Suspense fallback={<div />}>
          <FeedbackWidget />
        </Suspense>

        {/* Global Add Contact Modal */}
        <Suspense fallback={<div />}>
          <ContactModal
            open={appState.showGlobalAddModal}
            onOpenChange={setShowGlobalAddModal}
            onSubmit={handleAddContact}
            mode="create"
            initialStep={1}
          />
        </Suspense>
      </div>
    </SidebarContext.Provider>
  );
};
