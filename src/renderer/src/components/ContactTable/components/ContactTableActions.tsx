import React from 'react';
import { Link } from 'react-router';
import {
  MoreHorizontal,
  User,
  Mail,
  Phone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Button } from '../../ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '../../ui/DropdownMenu';
import { Contact } from '../../../types/contacts';

interface ContactTableActionsProps {
  contact: Contact;
  onDelete: (contact: Contact) => void;
  onEnhance: (contactId: string) => void;
  onContactView: (contactId: string) => void;
}

export const ContactTableActions: React.FC<ContactTableActionsProps> = ({
  contact,
  onDelete,
  onEnhance,
  onContactView,
}) => {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
          <span className="sr-only">
            Open menu for {contact.first_name} {contact.last_name}
          </span>
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Actions</DropdownMenuLabel>

        <DropdownMenuItem asChild>
          <Link
            to={`/contacts/${contact.id}`}
            className="flex items-center"
            onClick={() => onContactView(contact.id)}
          >
            <User className="mr-2 h-4 w-4" />
            View contact
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem>
          <Mail className="mr-2 h-4 w-4" />
          Send email
        </DropdownMenuItem>

        <DropdownMenuItem>
          <Phone className="mr-2 h-4 w-4" />
          Call contact
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          onClick={() => onEnhance(contact.id)}
          className="text-blue-600 dark:text-blue-400"
        >
          <Sparkles className="mr-2 h-4 w-4" />
          Enhance with AI
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          className="text-red-600 dark:text-red-400"
          onClick={() => onDelete(contact)}
        >
          <Trash2 className="mr-2 h-4 w-4" />
          Delete contact
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
