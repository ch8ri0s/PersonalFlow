import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FaUser, FaBuilding, FaBell, FaEnvelope } from 'react-icons/fa';
import { Contact, Organization, Reminder } from '../../../types/database';
import { useTranslation } from '../hooks/useTranslation';
import { useAnalytics } from '../hooks/useAnalytics';

interface ReminderApiResponse {
  success: boolean;
  message?: string;
  data?: Reminder[];
}

interface DashboardMetrics {
  totalContacts: number;
  totalOrganizations: number;
  pendingReminders: number;
}

const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { tDashboard, tNavigation, tMessages } = useTranslation();
  // This will automatically track the dashboard page view
  useAnalytics();
  const [recentContacts, setRecentContacts] = useState<Contact[]>([]);
  const [upcomingReminders, setUpcomingReminders] = useState<Reminder[]>([]);
  const [metrics, setMetrics] = useState<DashboardMetrics>({
    totalContacts: 0,
    totalOrganizations: 0,
    pendingReminders: 0,
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    const loadDashboardData = async () => {
      setIsLoading(true);
      try {
        // Load recent contacts - getContacts may return wrapped response
        const contactsResponse = await window.api.getContacts();
        let contacts: Contact[] = [];

        // Handle both wrapped response and direct array formats
        if (contactsResponse && typeof contactsResponse === 'object' && 'success' in contactsResponse && 
            (contactsResponse as any).success && Array.isArray((contactsResponse as any).data)) {
          // Wrapped response format: {success: true, data: Contact[]}
          contacts = (contactsResponse as any).data;
        } else if (Array.isArray(contactsResponse)) {
          // Direct array response format: Contact[]
          contacts = contactsResponse;
        } else {
          console.error('Failed to load contacts: Unexpected response format', contactsResponse);
          window.api.log('error', `Unexpected contacts response format: ${JSON.stringify(contactsResponse)}`);
        }

        // Set recent contacts (top 5)
        setRecentContacts(contacts.slice(0, 5));

        // Get metrics - total contacts count
        const totalContacts = contacts.length;

        // Load upcoming reminders - returns wrapped response {success: true, data: Array}
        const remindersResponse = await (window.api as any).getUpcomingReminders();
        let reminders = [];

        // Handle the wrapped response format
        if (remindersResponse && remindersResponse.success && Array.isArray(remindersResponse.data)) {
          reminders = remindersResponse.data;
        } else if (Array.isArray(remindersResponse)) {
          // Fallback for direct array response
          reminders = remindersResponse;
        } else {
          console.error('Failed to load reminders: Unexpected response format', remindersResponse);
        }

        // Set upcoming reminders
        setUpcomingReminders(reminders);

        // Fetch companies - use company tracking API instead of organizations
        const companiesResponse = await (window.api as any).invoke('company:getStats');
        let totalOrganizations = 0;

        // Handle the company stats response format
        if (companiesResponse && typeof companiesResponse === 'object' && 'totalCompanies' in companiesResponse) {
          totalOrganizations = companiesResponse.totalCompanies;
        } else {
          console.error('Failed to load companies: Unexpected response format', companiesResponse);
        }

        // Set all metrics
        setMetrics({
          totalContacts,
          totalOrganizations,
          pendingReminders: reminders.length,
        });
      } catch (error) {
        window.api.log('error', `Error loading dashboard data: ${error instanceof Error ? error.message : String(error)}`);
        setRecentContacts([]);
        setUpcomingReminders([]);
        setMetrics({
          totalContacts: 0,
          totalOrganizations: 0,
          pendingReminders: 0,
        });
      } finally {
        setIsLoading(false);
      }
    };

    loadDashboardData();
  }, []);

  return (
    <div className="container mx-auto px-4 pb-8">
      <div className="mb-6">
        <h2 className="text-2xl font-bold tracking-tight">{tDashboard('title')}</h2>
      </div>

      {isLoading ? (
        <div className="flex h-48 items-center justify-center">
          <p className="text-muted-foreground">{tDashboard('loadingData')}</p>
        </div>
      ) : (
        <>
          <div className="mb-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            <div 
              className="flex items-center rounded-lg border bg-card p-6 shadow-sm cursor-pointer transition-all hover:shadow-md hover:border-primary/50"
              onClick={() => navigate('/contacts')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  navigate('/contacts');
                }
              }}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                <FaUser className="h-6 w-6" />
              </div>
              <div className="ml-4">
                <h3 className="text-2xl font-semibold">{metrics.totalContacts}</h3>
                <p className="text-sm text-muted-foreground">{tDashboard('totalContacts')}</p>
              </div>
            </div>

            <div 
              className="flex items-center rounded-lg border bg-card p-6 shadow-sm cursor-pointer transition-all hover:shadow-md hover:border-primary/50"
              onClick={() => navigate('/organizations')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  navigate('/organizations');
                }
              }}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                <FaBuilding className="h-6 w-6" />
              </div>
              <div className="ml-4">
                <h3 className="text-2xl font-semibold">{metrics.totalOrganizations}</h3>
                <p className="text-sm text-muted-foreground">{tNavigation('companies')}</p>
              </div>
            </div>

            <div 
              className="flex items-center rounded-lg border bg-card p-6 shadow-sm cursor-pointer transition-all hover:shadow-md hover:border-primary/50"
              onClick={() => navigate('/reminders')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  navigate('/reminders');
                }
              }}
            >
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                <FaBell className="h-6 w-6" />
              </div>
              <div className="ml-4">
                <h3 className="text-2xl font-semibold">{metrics.pendingReminders}</h3>
                <p className="text-sm text-muted-foreground">{tDashboard('upcomingReminders')}</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div>
              <div className="rounded-lg border bg-card shadow-sm">
                <div className="flex items-center justify-between border-b p-4">
                  <h3 className="text-lg font-medium">{tDashboard('recentActivity')}</h3>
                  <Link to="/contacts" className="text-sm text-primary hover:underline">
                    {tNavigation('contacts')}
                  </Link>
                </div>

                <div>
                  {recentContacts.length > 0 ? (
                    recentContacts.map((contact) => {
                      const fullName = `${contact.first_name || ''} ${
                        contact.last_name || ''
                      }`.trim();
                      return (
                        <Link
                          to={`/contacts/${contact.id}`}
                          className="flex items-center border-b p-3 transition-colors hover:bg-muted/50"
                          key={contact.id}
                        >
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary text-white">
                            {fullName.substring(0, 2).toUpperCase() || '??'}
                          </div>
                          <div className="ml-3">
                            <h4 className="text-sm font-medium">{fullName || 'Unnamed Contact'}</h4>
                            <p className="text-xs text-muted-foreground">{contact.company || ''}</p>
                          </div>
                        </Link>
                      );
                    })
                  ) : (
                    <p className="py-6 text-center text-sm text-muted-foreground">{tMessages('noContactsFound')}</p>
                  )}
                </div>
              </div>
            </div>

            <div>
              <div className="rounded-lg border bg-card shadow-sm">
                <div className="flex items-center justify-between border-b p-4">
                  <h3 className="text-lg font-medium">{tDashboard('upcomingReminders')}</h3>
                  <Link to="/reminders" className="text-sm text-primary hover:underline">
                    {tNavigation('reminders')}
                  </Link>
                </div>

                <div>
                  {upcomingReminders.length > 0 ? (
                    upcomingReminders.map((reminder) => (
                      <div className="flex items-center border-b p-3" key={reminder.id}>
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                          <FaBell className="h-4 w-4" />
                        </div>
                        <div className="ml-3">
                          <h4 className="text-sm font-medium">{reminder.title}</h4>
                          <p className="text-xs text-muted-foreground">
                            {new Date(reminder.due_date).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="py-6 text-center text-sm text-muted-foreground">{tMessages('noUpcomingReminders')}</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export default Dashboard;
