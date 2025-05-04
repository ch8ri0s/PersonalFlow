import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { FaUser, FaBuilding, FaBell, FaEnvelope } from 'react-icons/fa';
import '../styles/Dashboard.css';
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
    <div className="dashboard-container">
      <div className="section-header">
        <h2>Dashboard</h2>
      </div>

      {isLoading ? (
        <div className="loading-indicator">
          <p>Loading dashboard data...</p>
        </div>
      ) : (
        <>
          <div className="metrics-grid">
            <div className="metric-card">
              <div className="metric-icon">
                <FaUser />
              </div>
              <div className="metric-data">
                <h3>{metrics.totalContacts}</h3>
                <p>Total Contacts</p>
              </div>
            </div>

            <div className="metric-card">
              <div className="metric-icon">
                <FaBuilding />
              </div>
              <div className="metric-data">
                <h3>{metrics.totalOrganizations}</h3>
                <p>Organizations</p>
              </div>
            </div>

            <div className="metric-card">
              <div className="metric-icon">
                <FaBell />
              </div>
              <div className="metric-data">
                <h3>{metrics.pendingReminders}</h3>
                <p>Pending Reminders</p>
              </div>
            </div>
          </div>

          <div className="dashboard-sections">
            <div className="dashboard-section">
              <div className="card">
                <div className="card-header">
                  <h3>Recent Contacts</h3>
                  <Link to="/contacts" className="btn btn-outline">
                    View All
                  </Link>
                </div>

                <div className="contacts-list">
                  {recentContacts.length > 0 ? (
                    recentContacts.map((contact) => {
                      const fullName = `${contact.first_name || ''} ${
                        contact.last_name || ''
                      }`.trim();
                      return (
                        <Link
                          to={`/contacts/${contact.id}`}
                          className="contact-item"
                          key={contact.id}
                        >
                          <div className="contact-avatar">
                            {fullName.substring(0, 2).toUpperCase() || '??'}
                          </div>
                          <div className="contact-info">
                            <h4>{fullName || 'Unnamed Contact'}</h4>
                            <p>{contact.company || ''}</p>
                          </div>
                        </Link>
                      );
                    })
                  ) : (
                    <p className="empty-state">No contacts found</p>
                  )}
                </div>
              </div>
            </div>

            <div className="dashboard-section">
              <div className="card">
                <div className="card-header">
                  <h3>Upcoming Reminders</h3>
                  <Link to="/reminders" className="btn btn-outline">
                    View All
                  </Link>
                </div>

                <div className="reminders-list">
                  {upcomingReminders.length > 0 ? (
                    upcomingReminders.map((reminder) => (
                      <div className="reminder-item" key={reminder.id}>
                        <div className="reminder-icon">
                          <FaEnvelope />
                        </div>
                        <div className="reminder-info">
                          <h4>{reminder.title}</h4>
                          <p>
                            {new Date(reminder.due_date).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="empty-state">No upcoming reminders</p>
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
