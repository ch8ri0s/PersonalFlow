import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { FaEllipsisH } from 'react-icons/fa';
import {
  Search,
  PlusCircle,
  ChevronDown,
  MoreHorizontal,
  Mail,
  Phone,
  Building,
  User,
} from 'lucide-react';

import { Contact } from '../types';
import { Avatar, AvatarFallback } from './ui/avatar';
import { Button } from './ui/button';
import { Input } from './ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from './ui/table';

interface ContactTableProps {
  contacts: Contact[];
  isLoading: boolean;
  onCreateContact?: () => void;
}

const ContactTable: React.FC<ContactTableProps> = ({
  contacts,
  isLoading,
  onCreateContact,
}) => {
  const [searchTerm, setSearchTerm] = useState<string>('');

  const filteredContacts = contacts.filter((contact) => {
    if (!searchTerm) return true;

    const searchLower = searchTerm.toLowerCase();
    const fullName = `${contact.first_name || ''} ${
      contact.last_name || ''
    }`.trim();

    return (
      fullName.toLowerCase().includes(searchLower) ||
      (contact.email && contact.email.toLowerCase().includes(searchLower)) ||
      (contact.company &&
        contact.company.toLowerCase().includes(searchLower)) ||
      (contact.job_title &&
        contact.job_title.toLowerCase().includes(searchLower))
    );
  });

  const getInitials = (contact: Contact) => {
    const first = contact.first_name?.[0] || '';
    const last = contact.last_name?.[0] || '';
    return (first + last).toUpperCase() || '?';
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="relative w-full max-w-sm">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search contacts..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-8"
          />
        </div>
        <Button onClick={onCreateContact} className="ml-auto">
          <PlusCircle className="mr-2 h-4 w-4" />
          Add Contact
        </Button>
      </div>

      {isLoading ? (
        <div className="flex h-[300px] items-center justify-center">
          <p>Loading contacts...</p>
        </div>
      ) : filteredContacts.length > 0 ? (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Company</TableHead>
                <TableHead>Job Title</TableHead>
                <TableHead></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredContacts.map((contact) => {
                const fullName = `${contact.first_name || ''} ${
                  contact.last_name || ''
                }`.trim();

                return (
                  <TableRow key={contact.id}>
                    <TableCell className="font-medium">
                      <Link
                        to={`/contacts/${contact.id}`}
                        className="flex items-center gap-2 hover:underline"
                      >
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="bg-primary text-white">
                            {getInitials(contact)}
                          </AvatarFallback>
                        </Avatar>
                        <span>{fullName || 'Unnamed Contact'}</span>
                      </Link>
                    </TableCell>
                    <TableCell>
                      {contact.email ? (
                        <a
                          href={`mailto:${contact.email}`}
                          className="flex items-center gap-1 text-muted-foreground hover:text-foreground"
                        >
                          <Mail className="h-3.5 w-3.5" />
                          {contact.email}
                        </a>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {contact.phone ? (
                        <div className="flex items-center gap-1 text-muted-foreground">
                          <Phone className="h-3.5 w-3.5" />
                          {contact.phone}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {contact.company || contact.organization ? (
                        <div className="flex items-center gap-1 text-muted-foreground">
                          <Building className="h-3.5 w-3.5" />
                          {contact.company || contact.organization}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {contact.job_title ? (
                        <div className="flex items-center gap-1 text-muted-foreground">
                          <User className="h-3.5 w-3.5" />
                          {contact.job_title}
                        </div>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link to={`/contacts/${contact.id}/edit`}>
                        <Button variant="ghost" size="icon" className="h-8 w-8">
                          <MoreHorizontal className="h-4 w-4" />
                          <span className="sr-only">More options</span>
                        </Button>
                      </Link>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : (
        <div className="flex h-[300px] flex-col items-center justify-center rounded-md border border-dashed p-8 text-center">
          <div className="mx-auto flex max-w-[420px] flex-col items-center justify-center text-center">
            <User className="h-10 w-10 text-muted-foreground" />
            <h3 className="mt-4 text-lg font-semibold">No contacts found</h3>
            <p className="mb-4 mt-2 text-sm text-muted-foreground">
              {searchTerm
                ? `No contacts match "${searchTerm}". Try a different search.`
                : "You don't have any contacts yet. Add your first contact to get started."}
            </p>
            <Button onClick={onCreateContact}>
              <PlusCircle className="mr-2 h-4 w-4" />
              Add Contact
            </Button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ContactTable;
