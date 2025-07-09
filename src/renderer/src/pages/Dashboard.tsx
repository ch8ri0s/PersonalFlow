import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FaUser, FaBuilding, FaBell, FaEnvelope } from 'react-icons/fa';
import { Contact, Organization, Reminder } from '../types/index';
import { useTranslation } from '../hooks/useTranslation';
import { useAnalytics } from '../hooks/useAnalytics';
import { LoadingSpinner } from '../components/LoadingSpinner';
import { ErrorMessage } from '../components/ErrorMessage';
import ReminderList from '../components/ReminderList';
import ContactList from '../components/ContactList';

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

export const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { tDashboard, tNavigation, tMessages } = useTranslation();
  // This will automatically track the dashboard page view
  useAnalytics();
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [recentContacts, setRecentContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [metrics, setMetrics] = useState<DashboardMetrics>({
    totalContacts: 0,
    totalOrganizations: 0,
    pendingReminders: 0,
  });

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        setLoading(true);
        const remindersResult = await (window.api as any).invoke('reminder:getUpcoming');
        setReminders(remindersResult);
        const contactsResult = await (window.api as any).invoke('contact:getRecent');
        
        // Handle ServiceResult format: { success: true, data: [...] }
        if (contactsResult && typeof contactsResult === 'object' && 'success' in contactsResult) {
          if (contactsResult.success && contactsResult.data) {
            setRecentContacts(Array.isArray(contactsResult.data) ? contactsResult.data : []);
          } else {
            console.error('Failed to load recent contacts:', contactsResult.message);
            setRecentContacts([]);
          }
        } else {
          // Fallback for raw array format
          setRecentContacts(Array.isArray(contactsResult) ? contactsResult : []);
        }

        // Get total contacts count from all contacts, not just recent
        const allContactsResult = await (window.api as any).invoke('contact:getAll');
        let totalContacts = 0;
        
        if (allContactsResult && typeof allContactsResult === 'object' && 'success' in allContactsResult) {
          if (allContactsResult.success && allContactsResult.data) {
            totalContacts = Array.isArray(allContactsResult.data) ? allContactsResult.data.length : 0;
          }
        } else {
          totalContacts = Array.isArray(allContactsResult) ? allContactsResult.length : 0;
        }

        // Fetch companies - use company tracking API instead of organizations
        const companiesResponse = await (window.api as any).invoke('company:getStats');
        let totalOrganizations = 0;

        // Handle the ServiceResult wrapper format
        if (companiesResponse && companiesResponse.success && companiesResponse.data) {
          totalOrganizations = companiesResponse.data.totalCompanies || 0;
          console.log('Companies loaded successfully:', { totalOrganizations, response: companiesResponse.data });
        } else if (companiesResponse && typeof companiesResponse === 'object' && 'totalCompanies' in companiesResponse) {
          // Fallback for direct response format (backwards compatibility)
          totalOrganizations = companiesResponse.totalCompanies;
          console.log('Companies loaded (direct format):', { totalOrganizations });
        } else {
          console.error('Failed to load companies: Unexpected response format', companiesResponse);
          // Set to 0 as fallback
          totalOrganizations = 0;
        }

        // Set all metrics
        setMetrics({
          totalContacts,
          totalOrganizations,
          pendingReminders: remindersResult.length,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An unknown error occurred');
      } finally {
        setLoading(false);
      }
    };

    fetchDashboardData();
  }, []);

  if (loading) return <LoadingSpinner />;
  if (error) return <ErrorMessage message={error} />;

  return (
    <div className="container mx-auto px-4 pb-8">
      <div className="mb-6">
        <h2 className="text-2xl font-bold tracking-tight">{tDashboard('title')}</h2>
      </div>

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
                <ContactList contacts={recentContacts} onDeleteContact={() => {}} />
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
              {reminders.length > 0 ? (
                <ReminderList reminders={reminders} onComplete={() => {}} />
              ) : (
                <p className="py-6 text-center text-sm text-muted-foreground">{tMessages('noUpcomingReminders')}</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
