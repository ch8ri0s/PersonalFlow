import { useState } from 'react';
import { Sidebar } from './components/layout/Sidebar';
import { TopBar } from './components/layout/TopBar';
import { AIPanel } from './components/layout/AIPanel';
import { Dashboard } from './components/dashboard/Dashboard';
import { ContactsTable } from './components/contacts/ContactsTable';
import { ContactDetail } from './components/contacts/ContactDetail';
import { CompaniesTable } from './components/companies/CompaniesTable';
import { NetworkGraph } from './components/network/NetworkGraph';
import { Settings } from './components/settings/Settings';
import { ContactModal } from './components/contacts/AddContactModal';

type Route = 'dashboard' | 'contacts' | 'companies' | 'network' | 'settings';

interface Contact {
  id: string;
  name: string;
  email: string;
  company: string;
  role: string;
  phone: string;
  tags: string[];
  lastContact: string;
  status: 'active' | 'inactive' | 'lead';
  emails?: { type: string; value: string; primary?: boolean }[];
  phones?: { type: string; value: string; primary?: boolean }[];
  meetingIds?: { type: string; value: string; primary?: boolean }[];
  notes?: string;
  createdAt?: string;
}

interface Company {
  id: string;
  name: string;
  domain?: string;
  industry?: string;
  size?: string;
}

export default function App() {
  const [currentRoute, setCurrentRoute] = useState<Route>('dashboard');
  const [isAIPanelOpen, setIsAIPanelOpen] = useState(false);
  const [selectedContact, setSelectedContact] = useState<Contact | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  
  const [contacts, setContacts] = useState<Contact[]>([
    {
      id: '1',
      name: 'Sarah Johnson',
      email: 'sarah.j@techcorp.com',
      company: 'TechCorp',
      role: 'Product Manager',
      phone: '+1 (555) 123-4567',
      tags: ['client', 'high-priority'],
      lastContact: '2024-01-10',
      status: 'active',
      emails: [
        { type: 'work', value: 'sarah.j@techcorp.com', primary: true },
        { type: 'personal', value: 'sarah.johnson@gmail.com', primary: false }
      ],
      phones: [
        { type: 'work', value: '+1 (555) 123-4567', primary: true },
        { type: 'mobile', value: '+1 (555) 987-6543', primary: false }
      ],
      notes: 'Key contact for product decisions. Very responsive and professional.',
      createdAt: '2024-01-01'
    },
    {
      id: '2',
      name: 'Mike Chen',
      email: 'mike@startupxyz.com',
      company: 'StartupXYZ',
      role: 'CTO',
      phone: '+1 (555) 234-5678',
      tags: ['prospect', 'tech'],
      lastContact: '2024-01-05',
      status: 'lead',
      emails: [
        { type: 'work', value: 'mike@startupxyz.com', primary: true }
      ],
      phones: [
        { type: 'work', value: '+1 (555) 234-5678', primary: true }
      ],
      meetingIds: [
        { type: 'zoom', value: '123-456-789', primary: true }
      ],
      notes: 'Interested in our enterprise solution. Follow up next week.',
      createdAt: '2024-01-02'
    },
    {
      id: '3',
      name: 'Emma Wilson',
      email: 'emma@designco.com',
      company: 'Design Co',
      role: 'UX Designer',
      phone: '+1 (555) 345-6789',
      tags: ['partner', 'design'],
      lastContact: '2024-01-08',
      status: 'active',
      emails: [
        { type: 'work', value: 'emma@designco.com', primary: true }
      ],
      phones: [
        { type: 'work', value: '+1 (555) 345-6789', primary: true }
      ],
      notes: 'Great collaboration partner for design projects.',
      createdAt: '2024-01-03'
    },
    {
      id: '4',
      name: 'John Smith',
      email: 'john@acme.com',
      company: 'Acme Inc',
      role: 'Sales Director',
      phone: '+1 (555) 456-7890',
      tags: ['client'],
      lastContact: '2024-01-01',
      status: 'inactive',
      emails: [
        { type: 'work', value: 'john@acme.com', primary: true }
      ],
      phones: [
        { type: 'work', value: '+1 (555) 456-7890', primary: true }
      ],
      notes: 'Has not responded to recent emails. May need different approach.',
      createdAt: '2024-01-04'
    },
  ]);

  const [companies] = useState<Company[]>([
    { id: '1', name: 'TechCorp', domain: 'techcorp.com', industry: 'Technology', size: '201-1000' },
    { id: '2', name: 'StartupXYZ', domain: 'startupxyz.com', industry: 'Technology', size: '11-50' },
    { id: '3', name: 'Design Co', domain: 'designco.com', industry: 'Design', size: '51-200' },
    { id: '4', name: 'Acme Inc', domain: 'acme.com', industry: 'Manufacturing', size: '1000+' },
    { id: '5', name: 'Innovation Labs', domain: 'innovlabs.com', industry: 'Technology', size: '51-200' },
    { id: '6', name: 'Creative Agency', domain: 'creative.agency', industry: 'Marketing', size: '11-50' },
  ]);

  const handleContactSelect = (contact: Contact) => {
    setSelectedContact(contact);
  };

  const handleBackToContacts = () => {
    setSelectedContact(null);
  };

  const handleEditContact = () => {
    setIsEditModalOpen(true);
  };

  const handleContactAdded = (newContact: Contact) => {
    setContacts(prev => [...prev, newContact]);
  };

  const handleContactUpdated = (updatedContact: Contact) => {
    setContacts(prev => prev.map(contact => 
      contact.id === updatedContact.id ? updatedContact : contact
    ));
    setSelectedContact(updatedContact);
    setIsEditModalOpen(false);
  };

  const handleContactDeleted = (contactId: string) => {
    setContacts(prev => prev.filter(c => c.id !== contactId));
    if (selectedContact?.id === contactId) {
      setSelectedContact(null);
    }
  };

  const renderContent = () => {
    switch (currentRoute) {
      case 'dashboard':
        return <Dashboard />;
      case 'contacts':
        if (selectedContact) {
          return (
            <ContactDetail
              contact={selectedContact}
              onBack={handleBackToContacts}
              onEdit={handleEditContact}
            />
          );
        }
        return (
          <ContactsTable 
            contacts={contacts}
            companies={companies}
            onContactSelect={handleContactSelect}
            onContactAdded={handleContactAdded}
            onContactDeleted={handleContactDeleted}
          />
        );
      case 'companies':
        return <CompaniesTable />;
      case 'network':
        return <NetworkGraph />;
      case 'settings':
        return <Settings />;
      default:
        return <Dashboard />;
    }
  };

  const handleNavigate = (route: Route) => {
    // Clear selected contact when navigating away from contacts
    if (route !== 'contacts') {
      setSelectedContact(null);
    }
    setCurrentRoute(route);
  };

  return (
    <div className="flex h-screen bg-background">
      {/* Sidebar */}
      <Sidebar 
        activeRoute={currentRoute} 
        onNavigate={handleNavigate}
      />
      
      {/* Main content area */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar */}
        <TopBar 
          onAIPanelToggle={() => setIsAIPanelOpen(!isAIPanelOpen)}
          onContactAdded={handleContactAdded}
          existingContacts={contacts}
          existingCompanies={companies}
        />
        
        {/* Main content */}
        <main className="flex-1 overflow-auto p-6">
          {renderContent()}
        </main>
      </div>
      
      {/* Edit Contact Modal */}
      {selectedContact && (
        <ContactModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          onSave={handleContactAdded}
          onUpdate={handleContactUpdated}
          editContact={selectedContact}
          mode="edit"
          existingContacts={contacts}
          existingCompanies={companies}
        />
      )}
      
      {/* AI Panel */}
      <AIPanel isOpen={isAIPanelOpen} onClose={() => setIsAIPanelOpen(false)} />
    </div>
  );
}