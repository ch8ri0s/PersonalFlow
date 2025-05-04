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
    pendingReminders: 0
  });
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    const loadDashboardData = async () => {
      setIsLoading(true);
      try {
        // Load recent contacts - Fetch all and slice
        // const allContactsResult = await window.api.invoke('contact:getAll');
        const contactsResponse = await window.api.getContacts() as { success: boolean, data: Contact[] };
        // setRecentContacts((allContactsResult || []).slice(0, 5)); 
        if (contactsResponse?.data) { // Check if response is valid
          setRecentContacts((contactsResponse.data || []).slice(0, 5)); // Slice for recent
        } else {
          console.error('Failed to load contacts: No response received');
          setRecentContacts([]);
        }
        
        // Load upcoming reminders
        // Assuming getUpcomingReminders still uses the old success/data format until verified
        const remindersResponse = await window.api.getUpcomingReminders() as ReminderApiResponse;
        if (remindersResponse?.success) {
          setUpcomingReminders(remindersResponse.data || []);
        } else {
          console.error('Failed to load upcoming reminders:', remindersResponse?.message);
          setUpcomingReminders([]);
        }
        
        // Get metrics
        // const allContactsResponse = await window.api.getContacts(); 
        const allContacts = contactsResponse?.data || []; // Reuse the contacts fetched earlier
        const totalContacts = allContacts.length;

        // Fetch organizations
        const orgsResponse = await window.api.getOrganizations() as { success: boolean, data: Organization[] };
        const totalOrganizations = orgsResponse?.data ? orgsResponse.data.length : 0;
        
        setMetrics({
          totalContacts,
          totalOrganizations, 
          pendingReminders: (remindersResponse?.data || []).length // Safely access data
        });
      } catch (error) {
        console.error('Error loading dashboard data:', error);
        setRecentContacts([]);
        setUpcomingReminders([]);
        setMetrics({
          totalContacts: 0,
          totalOrganizations: 0,
          pendingReminders: 0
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
                  <Link to="/contacts" className="btn btn-outline">View All</Link>
                </div>
                
                <div className="contacts-list">
                  {recentContacts.length > 0 ? (
                    recentContacts.map(contact => {
                      const fullName = `${contact.first_name || ''} ${contact.last_name || ''}`.trim();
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
                  <Link to="/reminders" className="btn btn-outline">View All</Link>
                </div>
                
                <div className="reminders-list">
                  {upcomingReminders.length > 0 ? (
                    upcomingReminders.map(reminder => (
                      <div className="reminder-item" key={reminder.id}>
                        <div className="reminder-icon">
                          <FaEnvelope />
                        </div>
                        <div className="reminder-info">
                          <h4>{reminder.title}</h4>
                          <p>{new Date(reminder.due_date).toLocaleDateString()}</p>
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