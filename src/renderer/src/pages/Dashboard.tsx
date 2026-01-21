 
import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Users, Building2 } from 'lucide-react';
import { Contact } from '../types/index';
import { useTranslation, useAnalytics } from '../hooks';
import { useUnifiedData, useUnifiedMutation } from '../hooks/domain/useUnifiedData';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorMessage } from '../components/ErrorMessage';
import ContactList from '../components/ContactList';
import { ContactModal } from '../components/ContactModal';
import { logger } from '../utils/logger';
import type { StreamlinedContactData, WorkflowOptions } from '../types/streamlinedContact';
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

  // Use unified data interface for recent contacts (top 5 most recently updated)
  const {
    data: recentContacts,
    loading,
    error,
  } = useUnifiedData<Contact[]>({
    entityType: 'contact',
    operation: 'get',
    sort: [{ field: 'updated_at', direction: 'desc' }],
    limit: 5,
  });

  // Use unified data interface for all contacts count
  const { data: allContacts } = useUnifiedData({
    entityType: 'contact',
    operation: 'get',
  });

  // Use unified data interface for companies
  const { data: companies } = useUnifiedData({
    entityType: 'company',
    operation: 'get',
  });

  // Use unified mutation for contact operations
  const { mutate: deleteContactMutation } = useUnifiedMutation();

  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);

  // Calculate metrics from unified data
  const metrics: DashboardMetrics = {
    totalContacts: allContacts?.length || 0,
    totalCompanies: companies?.length || 0,
  };

  // No longer needed - useUnifiedData handles service readiness automatically

  // Data fetching now handled by useUnifiedData hooks above

  const handleEditContact = (contact: Contact) => {
    setSelectedContact(contact);
    setIsEditModalOpen(true);
  };

  const handleDeleteContact = async (contactId: string) => {
    try {
      await deleteContactMutation({
        entityType: 'contact',
        operation: 'delete',
        id: contactId,
      });

      logger.info('Contact deleted successfully through unified data service');
      // Real-time updates handled by useUnifiedData subscriptions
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
              <h3 className="text-[15px] font-medium text-foreground">
                {tDashboard('recentActivity')}
              </h3>
              <Link
                to="/contacts"
                className="text-xs text-blue-primary hover:text-blue-primary/80 transition-colors"
              >
                {tNavigation('contacts')}
              </Link>
            </div>

            <div>
              {recentContacts && recentContacts.length > 0 ? (
                <ContactList
                  contacts={recentContacts || []}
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
        <ContactModal
          variant="form"
          mode="update"
          open={isEditModalOpen}
          onOpenChange={(open) => {
            if (!open) {
              setIsEditModalOpen(false);
              setSelectedContact(null);
            }
          }}
          onSubmit={async (_data: StreamlinedContactData, _options: WorkflowOptions) => {
            logger.info('Contact updated successfully');
            setIsEditModalOpen(false);
            setSelectedContact(null);
            // Trigger data refresh by clearing cache
            import('../services/UnifiedDataService').then(({ dataService }) => {
              dataService.clearCache('contact');
              logger.debug(
                'Cleared contact cache after contact update in dashboard'
              );
            });
          }}
          displayMode="simple"
          contactId={selectedContact.id}
          initialData={{
            firstName: selectedContact.firstName,
            lastName: selectedContact.lastName,
            jobTitle: selectedContact.jobTitle || undefined,
            companyName: selectedContact.company || undefined,
            notes: selectedContact.notes || undefined,
            emails:
              selectedContact.emails?.map((e) => ({
                value: e.email,
                isPrimary: e.isPrimary,
                type: e.type || 'work',
              })) || [],
            phones:
              selectedContact.phones?.map((p) => ({
                value: p.phone,
                isPrimary: p.isPrimary,
                type: p.type || 'work',
              })) || [],
            linkedinUrl: selectedContact.linkedin || undefined,
          }}
        />
      )}
    </div>
  );
};

export default Dashboard;
