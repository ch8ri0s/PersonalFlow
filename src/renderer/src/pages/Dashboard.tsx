import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FaUser, FaBuilding, FaBell, FaEnvelope } from 'react-icons/fa';
import { Contact, Organization, Reminder } from '../types';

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
        // Load recent contacts - Fetch all and slice
        const contactsResponse = await window.api.getContacts();
        let contacts = [];

        // Handle different response formats
        if (contactsResponse) {
          if (contactsResponse.success === false) {
            // Error response
            window.api.log('error', `Failed to load contacts: ${contactsResponse.message}`);
            setRecentContacts([]);
          } else if (Array.isArray(contactsResponse.data)) {
            // Success response with data array
            contacts = contactsResponse.data;
          } else if (Array.isArray(contactsResponse)) {
            // Direct array response
            contacts = contactsResponse;
          } else {
            // Unknown format
            window.api.log('error', 'Unexpected contacts response format');
            setRecentContacts([]);
          }
        } else {
          window.api.log('error', 'Failed to load contacts: undefined response');
          setRecentContacts([]);
        }

        // Set recent contacts (top 5)
        setRecentContacts(contacts.slice(0, 5));

        // Get metrics - total contacts count
        const totalContacts = contacts.length;

        // Load upcoming reminders
        const remindersResponse = await window.api.getUpcomingReminders();
        let reminders = [];

        // Handle both response formats: {success, data} and direct array
        if (Array.isArray(remindersResponse)) {
          // Direct array returned
          reminders = remindersResponse;
        } else if (
          remindersResponse?.success &&
          Array.isArray(remindersResponse.data)
        ) {
          // {success, data} format
          reminders = remindersResponse.data;
        } else {
          console.error(
            'Failed to load reminders: Unexpected response format',
            remindersResponse
          );
        }

        // Set upcoming reminders
        setUpcomingReminders(reminders);

        // Fetch organizations
        const orgsResponse = await window.api.getOrganizations();
        let organizations = [];
        let totalOrganizations = 0;

        // Handle both response formats: {success, data} and direct array
        if (Array.isArray(orgsResponse)) {
          // Direct array returned
          organizations = orgsResponse;
          totalOrganizations = orgsResponse.length;
        } else if (orgsResponse?.data && Array.isArray(orgsResponse.data)) {
          // {success, data} format
          organizations = orgsResponse.data;
          totalOrganizations = orgsResponse.data.length;
        } else {
          console.error(
            'Failed to load organizations: Unexpected response format',
            orgsResponse
          );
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
        <h2 className="text-2xl font-bold tracking-tight">Dashboard</h2>
      </div>

      {isLoading ? (
        <div className="flex h-48 items-center justify-center">
          <p className="text-muted-foreground">Loading dashboard data...</p>
        </div>
      ) : (
        <>
          <div className="mb-8 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
            <div className="flex items-center rounded-lg border bg-card p-6 shadow-sm">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                <FaUser className="h-6 w-6" />
              </div>
              <div className="ml-4">
                <h3 className="text-2xl font-semibold">{metrics.totalContacts}</h3>
                <p className="text-sm text-muted-foreground">Total Contacts</p>
              </div>
            </div>

            <div className="flex items-center rounded-lg border bg-card p-6 shadow-sm">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                <FaBuilding className="h-6 w-6" />
              </div>
              <div className="ml-4">
                <h3 className="text-2xl font-semibold">{metrics.totalOrganizations}</h3>
                <p className="text-sm text-muted-foreground">Organizations</p>
              </div>
            </div>

            <div className="flex items-center rounded-lg border bg-card p-6 shadow-sm">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                <FaBell className="h-6 w-6" />
              </div>
              <div className="ml-4">
                <h3 className="text-2xl font-semibold">{metrics.pendingReminders}</h3>
                <p className="text-sm text-muted-foreground">Pending Reminders</p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div>
              <div className="rounded-lg border bg-card shadow-sm">
                <div className="flex items-center justify-between border-b p-4">
                  <h3 className="text-lg font-medium">Recent Contacts</h3>
                  <Link to="/contacts" className="text-sm text-primary hover:underline">
                    View All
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
                    <p className="py-6 text-center text-sm text-muted-foreground">No contacts found</p>
                  )}
                </div>
              </div>
            </div>

            <div>
              <div className="rounded-lg border bg-card shadow-sm">
                <div className="flex items-center justify-between border-b p-4">
                  <h3 className="text-lg font-medium">Upcoming Reminders</h3>
                  <Link to="/reminders" className="text-sm text-primary hover:underline">
                    View All
                  </Link>
                </div>

                <div>
                  {upcomingReminders.length > 0 ? (
                    upcomingReminders.map((reminder) => (
                      <div className="flex items-center border-b p-3" key={reminder.id}>
                        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                          <FaEnvelope className="h-4 w-4" />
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
                    <p className="py-6 text-center text-sm text-muted-foreground">No upcoming reminders</p>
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
