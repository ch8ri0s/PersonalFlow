// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Link } from 'react-router-dom';
import {
  MoreHorizontal,
  User,
  Mail,
  Phone,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuLabel,
} from '../../../ui';
import { Contact } from '../../../types/contacts';

interface ContactTableActionsProps {
  contact: Contact;
  onDelete: (contact: Contact) => void;
  onEnhance: (contactId: string) => void;
  onContactView: (contactId: string) => void;
  'data-testid'?: string;
}

export const ContactTableActions: React.FC<ContactTableActionsProps> = ({
  contact,
  onDelete,
  onEnhance,
  onContactView,
  'data-testid': dataTestId,
}) => {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          data-testid={dataTestId}
          variant="ghost"
          size="sm"
          className="h-8 w-8 p-0"
        >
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
            data-testid={`contact-table-actions-view-${contact.id}`}
            to={`/contacts/${contact.id}`}
            className="flex items-center"
            onClick={() => onContactView(contact.id)}
          >
            <User className="mr-2 h-4 w-4" />
            View contact
          </Link>
        </DropdownMenuItem>

        <DropdownMenuItem
          data-testid={`contact-table-actions-email-${contact.id}`}
        >
          <Mail className="mr-2 h-4 w-4" />
          Send email
        </DropdownMenuItem>

        <DropdownMenuItem
          data-testid={`contact-table-actions-call-${contact.id}`}
        >
          <Phone className="mr-2 h-4 w-4" />
          Call contact
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          data-testid={`contact-table-actions-enhance-${contact.id}`}
          onClick={() => onEnhance(contact.id)}
          className="text-primary"
        >
          <Sparkles className="mr-2 h-4 w-4" />
          Enhance with AI
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem
          data-testid={`contact-table-actions-delete-${contact.id}`}
          className="text-destructive"
          onClick={() => onDelete(contact)}
        >
          <Trash2 className="mr-2 h-4 w-4" />
          Delete contact
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
