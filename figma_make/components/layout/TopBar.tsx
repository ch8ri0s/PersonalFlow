import { Search, Plus, Moon, Sun, Bot } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Switch } from '../ui/switch';
import { useState } from 'react';
import { ContactModal } from '../contacts/AddContactModal';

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

interface TopBarProps {
  onAIPanelToggle: () => void;
  onContactAdded?: (contact: Contact) => void;
  existingContacts?: Contact[];
  existingCompanies?: Company[];
}

export function TopBar({ 
  onAIPanelToggle, 
  onContactAdded, 
  existingContacts = [], 
  existingCompanies = [] 
}: TopBarProps) {
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [isAddContactModalOpen, setIsAddContactModalOpen] = useState(false);

  const toggleTheme = () => {
    setIsDarkMode(!isDarkMode);
    document.documentElement.classList.toggle('dark');
  };

  const handleContactSave = (contact: Contact) => {
    if (onContactAdded) {
      onContactAdded(contact);
    }
  };

  return (
    <>
      <header className="border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="flex h-16 items-center px-6 gap-4">
          {/* Global Search */}
          <div className="flex-1 max-w-md relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search contacts, companies..."
              className="pl-10 bg-input-background text-foreground"
            />
          </div>
          
          {/* Actions */}
          <div className="flex items-center gap-2">
            {/* Quick Add Contact */}
            <Button size="sm" className="gap-2 btn-blue" onClick={() => setIsAddContactModalOpen(true)}>
              <Plus className="h-4 w-4" />
              Add Contact
            </Button>
            
            {/* Theme Toggle */}
            <div className="flex items-center gap-2">
              <Sun className="h-4 w-4 text-foreground" />
              <Switch
                checked={isDarkMode}
                onCheckedChange={toggleTheme}
                aria-label="Toggle dark mode"
              />
              <Moon className="h-4 w-4 text-foreground" />
            </div>
            
            {/* AI Panel Toggle */}
            <Button
              variant="outline"
              size="sm"
              onClick={onAIPanelToggle}
              className="gap-2 border-blue text-blue hover:bg-blue-accent"
            >
              <Bot className="h-4 w-4" />
              AI
            </Button>
          </div>
        </div>
      </header>

      {/* Add Contact Modal */}
      <ContactModal
        isOpen={isAddContactModalOpen}
        onClose={() => setIsAddContactModalOpen(false)}
        onSave={handleContactSave}
        mode="add"
        existingContacts={existingContacts}
        existingCompanies={existingCompanies}
      />
    </>
  );
}