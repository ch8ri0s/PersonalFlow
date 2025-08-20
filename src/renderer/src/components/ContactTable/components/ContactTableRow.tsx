import React from 'react';
import { Link } from 'react-router';
import { cn } from '../../../utils/cn';
import { Contact } from '../../../types/contacts';
import { Avatar, AvatarFallback, Badge } from '../../../ui';
import { ContactTableActions } from './ContactTableActions';
import { EditableCell } from './EditableCell';

interface ContactTableRowProps {
  contact: Contact;
  index: number;
  isSelected: boolean;
  onToggleSelection: (contactId: string) => void;
  onUpdateField: (
    contactId: string,
    field: string,
    value: string
  ) => Promise<void>;
  onDelete: (contact: Contact) => void;
  onEnhance: (contactId: string) => void;
  onContactView: (contactId: string) => void;
}

// Helper functions for modern contact schema
function getPrimaryEmail(contact: Contact): string {
  if (contact.emails && contact.emails.length > 0) {
    const primary = contact.emails.find((e) => e.is_primary);
    return primary?.email || contact.emails[0].email || '';
  }
  return '';
}

function getPrimaryPhone(contact: Contact): string {
  if (contact.phones && contact.phones.length > 0) {
    const primary = contact.phones.find((p) => p.is_primary);
    return primary?.phone || contact.phones[0].phone || '';
  }
  return '';
}

export const ContactTableRow: React.FC<ContactTableRowProps> = ({
  contact,
  index,
  isSelected,
  onToggleSelection,
  onUpdateField,
  onDelete,
  onEnhance,
  onContactView,
}) => {
  return (
    <tr
      className={cn(
        'transition-colors hover:bg-[var(--color-brand-50)] dark:hover:bg-[var(--color-brand-900)]/20',
        isSelected &&
          'bg-[var(--color-brand-100)] dark:bg-[var(--color-brand-900)]/20'
      )}
    >
      {/* Checkbox Column */}
      <td className="py-3 px-4">
        <div className="flex items-center">
          <input
            type="checkbox"
            className="h-4 w-4 text-brand-600 dark:text-brand-500 rounded border-[var(--color-gray-300)] dark:border-[var(--color-gray-700)] focus:ring-brand-500 dark:focus:ring-brand-400"
            checked={isSelected}
            onChange={() => onToggleSelection(contact.id)}
            aria-label={`Select ${contact.first_name} ${contact.last_name}`}
          />
        </div>
      </td>

      {/* Person Column - Avatar and Name */}
      <td className="py-3 px-4">
        <div className="flex items-center">
          <Avatar className="h-8 w-8 rounded-full mr-3 bg-brand-50 dark:bg-brand-900/30">
            <AvatarFallback className="bg-brand-100 dark:bg-brand-900 text-brand-700 dark:text-brand-400 font-medium">
              {(contact.first_name?.[0] || '') + (contact.last_name?.[0] || '')}
            </AvatarFallback>
          </Avatar>
          <div className="flex flex-col">
            <Link
              to={`/contacts/${contact.id}`}
              className="text-sm font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
            >
              {contact.first_name} {contact.last_name}
            </Link>
            {contact.tags && contact.tags.length > 0 && (
              <div className="flex gap-1 mt-1">
                {contact.tags?.map((tag) => (
                  <Badge key={tag} variant="outline" className="text-xs">
                    {tag}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </div>
      </td>

      {/* Last Name Column */}
      <td className="py-3 px-4">
        <EditableCell
          value={contact.last_name || ''}
          row={{ index, original: contact }}
          column={{ id: 'last_name' }}
          updateData={onUpdateField}
        />
      </td>

      {/* First Name Column */}
      <td className="py-3 px-4">
        <EditableCell
          value={contact.first_name || ''}
          row={{ index, original: contact }}
          column={{ id: 'first_name' }}
          updateData={onUpdateField}
        />
      </td>

      {/* Email Column */}
      <td className="py-3 px-4">
        <EditableCell
          value={getPrimaryEmail(contact)}
          row={{ index, original: contact }}
          column={{ id: 'email' }}
          updateData={onUpdateField}
        />
      </td>

      {/* Phone Column */}
      <td className="py-3 px-4">
        <EditableCell
          value={getPrimaryPhone(contact)}
          row={{ index, original: contact }}
          column={{ id: 'phone' }}
          updateData={onUpdateField}
        />
      </td>

      {/* Company Column */}
      <td className="py-3 px-4">
        <EditableCell
          value={contact.company || ''}
          row={{ index, original: contact }}
          column={{ id: 'company' }}
          updateData={onUpdateField}
        />
      </td>

      {/* Actions Column */}
      <td className="py-3 px-4 text-right">
        <ContactTableActions
          contact={contact}
          onDelete={onDelete}
          onEnhance={onEnhance}
          onContactView={onContactView}
        />
      </td>
    </tr>
  );
};
