import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Users, Building2 } from 'lucide-react';
import { Contact } from '../types/index';
import { useTranslation } from '../hooks/useTranslation';
import { useAnalytics } from '../hooks/useAnalytics';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorMessage } from '../components/ErrorMessage';
import ContactList from '../components/ContactList';
import EditContactModal from '../components/EditContactModal';
import { logger } from '../utils/logger';
import { PageHeader } from '../components/molecules/PageHeader';
import StatCard from '../components/molecules/StatCard';

interface DashboardMetrics {
  totalContacts: number;
  totalCompanies: number;
}

export const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { tDashboard, tNavigation, tMessages } = useTranslation();
  // This will automatically track the dashboard page view
  useAnalytics();
  const [recentContacts, setRecentContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<DashboardMetrics>({
    totalContacts: 0,
    totalCompanies: 0,
  });
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);

  useEffect(() => {
    // Small defer to allow render, but not too long
    const timer = setTimeout(() => {
      fetchDashboardData();
    }, 50);
    
    // Listen for services-ready event to retry loading data
    const handleServicesReady = () => {
      logger.info('Services are ready, retrying dashboard data fetch');
      fetchDashboardData();
    };
    
    // Setup services-ready listener with defensive checks
    let unsubscribe: (() => void) | null = null;
    let retryCount = 0;
    const maxRetries = 10; // Reduced for faster debugging - Max 1 second of retries
    
    // Give the preload script time to fully expose the API
    const setupListener = () => {
      try {
        // Debug what's actually available
        if (!window.api) {
          if (retryCount < maxRetries) {
            logger.warn(`window.api not available yet, retrying in 100ms (attempt ${retryCount + 1}/${maxRetries})`);
            retryCount++;
            setTimeout(setupListener, 100);
          } else {
            logger.error('window.api never became available after maximum retries');
          }
          return;
        }
        
        if (typeof window.api.on !== 'function') {
          if (retryCount < maxRetries) {
            logger.warn(`window.api.on not available yet, retrying in 100ms (attempt ${retryCount + 1}/${maxRetries})`);
            retryCount++;
            setTimeout(setupListener, 100);
          } else {
            logger.error('window.api.on never became available after maximum retries. Final API state:', {
              apiExists: !!window.api,
              onType: typeof window.api?.on,
              apiKeys: window.api ? Object.keys(window.api) : 'N/A'
            });
          }
          return;
        }
        
        // API is ready - use the source API structure
        unsubscribe = window.api.on('services-ready', handleServicesReady);
        logger.debug('services-ready listener setup successfully after', retryCount, 'retries');
      } catch (error) {
        logger.error('Failed to setup services-ready listener:', error);
        if (retryCount < maxRetries) {
          retryCount++;
          setTimeout(setupListener, 100);
        }
      }
    };
    
    // Setup listener - wait for DOM to be ready first
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        setTimeout(setupListener, 10);
      });
    } else {
      setTimeout(setupListener, 10);
    }
    
    return () => {
      clearTimeout(timer);
      unsubscribe?.();
    };
  }, []);

  const fetchDashboardData = async () => {
    try {
      setLoading(true);
      
      // Add timeout to prevent hanging if services aren't ready
      const contactsResult = await Promise.race([
        (window.api as any).invoke('contact:getRecent'),
        new Promise((_, reject) => 
          setTimeout(() => reject(new Error('Services not ready yet')), 2000)
        )
      ]);

        // Handle ServiceResult format: { success: true, data: [...] }
        if (
          contactsResult &&
          typeof contactsResult === 'object' &&
          'success' in contactsResult
        ) {
          if (contactsResult.success && contactsResult.data) {
            setRecentContacts(
              Array.isArray(contactsResult.data) ? contactsResult.data : []
            );
          } else {
            logger.error(
              'Failed to load recent contacts:',
              contactsResult.message
            );
            setRecentContacts([]);
          }
        } else {
          // Fallback for raw array format
          setRecentContacts(
            Array.isArray(contactsResult) ? contactsResult : []
          );
        }

        // Get total contacts count from all contacts, not just recent
        const allContactsResult = await Promise.race([
          (window.api as any).invoke('contact:getAll'),
          new Promise((_, reject) => 
            setTimeout(() => reject(new Error('Services not ready yet')), 2000)
          )
        ]);
        let totalContacts = 0;

        if (
          allContactsResult &&
          typeof allContactsResult === 'object' &&
          'success' in allContactsResult
        ) {
          if (allContactsResult.success && allContactsResult.data) {
            totalContacts = Array.isArray(allContactsResult.data)
              ? allContactsResult.data.length
              : 0;
          }
        } else {
          totalContacts = Array.isArray(allContactsResult)
            ? allContactsResult.length
            : 0;
        }

        // Fetch companies - use company:getAll instead of getStats for accurate count
        const companiesResponse = await Promise.race([
          (window.api as any).invoke('company:getAll'),
          new Promise((_, reject) => 
            setTimeout(() => reject(new Error('Services not ready yet')), 2000)
          )
        ]);
        let totalCompanies = 0;

        // Handle the ServiceResult wrapper format
        if (
          companiesResponse &&
          companiesResponse.success &&
          companiesResponse.data
        ) {
          totalCompanies = Array.isArray(companiesResponse.data)
            ? companiesResponse.data.length
            : 0;
          logger.info('Companies loaded successfully:', {
            totalCompanies,
            companiesCount: companiesResponse.data.length,
          });
        } else if (companiesResponse && Array.isArray(companiesResponse)) {
          // Fallback for direct array format (backwards compatibility)
          totalCompanies = companiesResponse.length;
          logger.info('Companies loaded (direct format):', { totalCompanies });
        } else {
          logger.error(
            'Failed to load companies: Unexpected response format',
            companiesResponse
          );
          // Set to 0 as fallback
          totalCompanies = 0;
        }

        // Set all metrics
        setMetrics({
          totalContacts,
          totalCompanies,
        });
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred';
        
        if (errorMessage.includes('Services not ready yet')) {
          // Don't show error for services not ready - just show loading state
          logger.info('Services not ready yet, UI will retry when services are available');
          setError(null);
        } else {
          setError(errorMessage);
        }
      } finally {
        setLoading(false);
      }
  };

  const handleEditContact = (contact: Contact) => {
    setSelectedContact(contact);
    setIsEditModalOpen(true);
  };

  const handleUpdateContact = async (contactData: Partial<Contact>) => {
    if (!selectedContact) return;

    try {
      const result = await (window.api as any).invoke(
        'contact:update',
        selectedContact.id,
        contactData
      );
      if (result && result.success) {
        // Update the contact in the recent contacts list
        setRecentContacts((prev) =>
          prev.map((c) =>
            c.id === selectedContact.id ? { ...c, ...contactData } : c
          )
        );
        setIsEditModalOpen(false);
        setSelectedContact(null);
      } else {
        logger.error('Failed to update contact:', result?.message);
      }
    } catch (error) {
      logger.error('Error updating contact:', { error });
    }
  };

  const handleDeleteContact = async (contactId: string) => {
    try {
      const result = await (window.api as any).invoke(
        'contact:delete',
        contactId
      );
      if (result && result.success) {
        // Remove the contact from the recent contacts list
        setRecentContacts((prev) => prev.filter((c) => c.id !== contactId));

        // Update the total contacts count
        setMetrics((prev) => ({
          ...prev,
          totalContacts: Math.max(0, prev.totalContacts - 1),
        }));
      } else {
        logger.error(
          'Failed to delete contact:',
          result?.message || 'Unknown error'
        );
      }
    } catch (error) {
      logger.error('Error deleting contact:', { error });
    }
  };

  if (loading) return <LoadingSpinner />;
  if (error) return <ErrorMessage message={error} />;

  return (
    <div className="container mx-auto px-4 pb-8">
      <PageHeader
        title={tDashboard('title')}
        description={tDashboard('description')}
      />

      <div className="mb-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        <StatCard
          icon={<Users className="h-6 w-6" />}
          value={metrics.totalContacts}
          label={tDashboard('totalContacts')}
          onClick={() => navigate('/contacts')}
          data-testid="stat-contacts"
        />
        <StatCard
          icon={<Building2 className="h-6 w-6" />}
          value={metrics.totalCompanies}
          label={tNavigation('companies')}
          onClick={() => navigate('/companies')}
          data-testid="stat-companies"
        />
      </div>

      <div className="grid grid-cols-1 gap-6">
        <div>
          <div className="rounded-[var(--radius-md)] bg-background">
            <div className="flex items-center justify-between p-4">
              <h3 className="text-[15px] font-medium text-foreground">{tDashboard('recentActivity')}</h3>
              <Link to="/contacts" className="text-xs text-blue-primary hover:text-blue-primary/80 transition-colors">
                {tNavigation('contacts')}
              </Link>
            </div>

            <div>
              {recentContacts.length > 0 ? (
                <ContactList
                  contacts={recentContacts}
                  onDeleteContact={handleDeleteContact}
                  onEditContact={handleEditContact}
                />
              ) : (
                <p className="py-6 text-center text-xs text-muted-foreground">
                  {tMessages('noContactsFound')}
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Edit Contact Modal */}
      {isEditModalOpen && selectedContact && (
        <EditContactModal
          open={isEditModalOpen}
          onOpenChange={(open) => {
            if (!open) {
              setIsEditModalOpen(false);
              setSelectedContact(null);
            }
          }}
          onSubmit={handleUpdateContact}
          contact={selectedContact}
        />
      )}
    </div>
  );
};

export default Dashboard;
