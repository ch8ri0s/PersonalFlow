import { useState } from 'react';
import { Search, Plus, MoreHorizontal, Trash2 } from 'lucide-react';
import { Input } from '../ui/input';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Checkbox } from '../ui/checkbox';
import { Avatar, AvatarFallback, AvatarImage } from '../ui/avatar';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../ui/table';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../ui/select';
import { ContactModal } from './AddContactModal';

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

interface ContactsTableProps {
  contacts: Contact[];
  companies: Company[];
  onContactSelect?: (contact: Contact) => void;
  onContactAdded?: (contact: Contact) => void;
  onContactDeleted?: (contactId: string) => void;
}

export function ContactsTable({ 
  contacts,
  companies = [],
  onContactSelect, 
  onContactAdded, 
  onContactDeleted 
}: ContactsTableProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedContacts, setSelectedContacts] = useState<string[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  const filteredContacts = contacts.filter(contact => {
    const matchesSearch = contact.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         contact.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         contact.company.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'all' || contact.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedContacts(filteredContacts.map(c => c.id));
    } else {
      setSelectedContacts([]);
    }
  };

  const handleSelectContact = (contactId: string, checked: boolean) => {
    if (checked) {
      setSelectedContacts(prev => [...prev, contactId]);
    } else {
      setSelectedContacts(prev => prev.filter(id => id !== contactId));
    }
  };

  const handleContactNameClick = (contact: Contact) => {
    if (onContactSelect) {
      onContactSelect(contact);
    }
  };

  const handleSaveContact = (newContact: Contact) => {
    if (onContactAdded) {
      onContactAdded(newContact);
    }
  };

  const handleDeleteContact = (contactId: string) => {
    if (onContactDeleted) {
      onContactDeleted(contactId);
    }
    setSelectedContacts(prev => prev.filter(id => id !== contactId));
  };

  const handleDeleteSelected = () => {
    selectedContacts.forEach(contactId => {
      if (onContactDeleted) {
        onContactDeleted(contactId);
      }
    });
    setSelectedContacts([]);
  };

  const getStatusBadgeVariant = (status: Contact['status']) => {
    switch (status) {
      case 'active': return 'default';
      case 'lead': return 'secondary';
      case 'inactive': return 'outline';
      default: return 'default';
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-foreground">Contacts</h1>
          <p className="text-muted-foreground">Manage your contact relationships</p>
        </div>
        <Button size="sm" onClick={() => setIsAddModalOpen(true)} className="btn-blue">
          <Plus className="mr-2 h-4 w-4" />
          Add Contact
        </Button>
      </div>

      {/* Filters and Search */}
      <div className="flex items-center gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search contacts..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-10"
          />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="lead">Lead</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Bulk Actions */}
      {selectedContacts.length > 0 && (
        <div className="flex items-center gap-2 p-3 bg-muted rounded-lg">
          <span className="text-sm text-foreground">{selectedContacts.length} contacts selected</span>
          <Button variant="destructive" size="sm" onClick={handleDeleteSelected}>
            <Trash2 className="mr-2 h-4 w-4" />
            Delete Selected
          </Button>
        </div>
      )}

      {/* Table */}
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">
                <Checkbox
                  checked={selectedContacts.length === filteredContacts.length && filteredContacts.length > 0}
                  onCheckedChange={handleSelectAll}
                />
              </TableHead>
              <TableHead className="text-foreground">Name</TableHead>
              <TableHead className="text-foreground">Company</TableHead>
              <TableHead className="text-foreground">Role</TableHead>
              <TableHead className="text-foreground">Email</TableHead>
              <TableHead className="text-foreground">Phone</TableHead>
              <TableHead className="text-foreground">Tags</TableHead>
              <TableHead className="text-foreground">Status</TableHead>
              <TableHead className="w-12"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredContacts.map((contact) => (
              <TableRow key={contact.id}>
                <TableCell>
                  <Checkbox
                    checked={selectedContacts.includes(contact.id)}
                    onCheckedChange={(checked) => handleSelectContact(contact.id, checked as boolean)}
                  />
                </TableCell>
                <TableCell>
                  <div className="flex items-center space-x-3">
                    <Avatar className="h-8 w-8">
                      <AvatarImage src={`/placeholder-avatar-${contact.id}.jpg`} />
                      <AvatarFallback className="bg-muted text-foreground">
                        {contact.name.split(' ').map(n => n[0]).join('')}
                      </AvatarFallback>
                    </Avatar>
                    <span 
                      className="font-medium cursor-pointer text-blue hover:underline transition-colors"
                      onClick={() => handleContactNameClick(contact)}
                    >
                      {contact.name}
                    </span>
                  </div>
                </TableCell>
                <TableCell className="text-foreground">{contact.company}</TableCell>
                <TableCell className="text-foreground">{contact.role}</TableCell>
                <TableCell className="text-foreground">{contact.email}</TableCell>
                <TableCell className="text-foreground">{contact.phone}</TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    {contact.tags.map((tag) => (
                      <Badge key={tag} variant="secondary" className="text-xs">
                        {tag}
                      </Badge>
                    ))}
                  </div>
                </TableCell>
                <TableCell>
                  <Badge variant={getStatusBadgeVariant(contact.status)}>
                    {contact.status}
                  </Badge>
                </TableCell>
                <TableCell>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="sm">
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => handleContactNameClick(contact)}>
                        View Details
                      </DropdownMenuItem>
                      <DropdownMenuItem 
                        className="text-destructive"
                        onClick={() => handleDeleteContact(contact.id)}
                      >
                        <Trash2 className="mr-2 h-4 w-4" />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Add Contact Modal */}
      <ContactModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSave={handleSaveContact}
        mode="add"
        existingContacts={contacts}
        existingCompanies={companies}
      />
    </div>
  );
}