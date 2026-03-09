// SPDX-License-Identifier: EUPL-1.2
import React, { type ReactElement } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '../../../utils/cn';
import { getPrimaryEmail, getPrimaryPhone } from '../../../utils/contactUtils';
import { Contact } from '../../../types/contacts';
import { Avatar, AvatarFallback, Badge } from '../../../ui';
import { ContactTableActions } from './ContactTableActions';
import { EditableCell } from '../../shared/EditableCell';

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

interface EditableFieldCellProps {
  contact: Contact;
  index: number;
  fieldId: string;
  value: string;
  onUpdateField: (
    contactId: string,
    field: string,
    value: string
  ) => Promise<void>;
}

interface ActionsCellProps {
  contact: Contact;
  onDelete: (contact: Contact) => void;
  onEnhance: (contactId: string) => void;
  onContactView: (contactId: string) => void;
}

// Render checkbox cell for row selection
function renderCheckboxCell(
  contact: Contact,
  isSelected: boolean,
  onToggleSelection: (contactId: string) => void
): ReactElement {
  return (
    <td className="py-3 px-4">
      <div className="flex items-center">
        <input
          data-testid={`contact-table-row-select-${contact.id}`}
          type="checkbox"
          className="h-4 w-4 text-brand-600 dark:text-brand-500 rounded border-[var(--color-gray-300)] dark:border-[var(--color-gray-700)] focus:ring-brand-500 dark:focus:ring-brand-400"
          checked={isSelected}
          onChange={() => onToggleSelection(contact.id)}
          aria-label={`Select ${contact.firstName} ${contact.lastName}`}
        />
      </div>
    </td>
  );
}

// Render person cell with avatar and name
function renderPersonCell(contact: Contact): ReactElement {
  return (
    <td className="py-3 px-4">
      <div className="flex items-center">
        <Avatar
          data-testid={`contact-table-row-avatar-${contact.id}`}
          className="h-8 w-8 rounded-full mr-3 bg-brand-50 dark:bg-brand-900/30"
        >
          <AvatarFallback className="bg-brand-100 dark:bg-brand-900 text-brand-700 dark:text-brand-400 font-medium">
            {(contact.firstName?.[0] || '') + (contact.lastName?.[0] || '')}
          </AvatarFallback>
        </Avatar>
        <div className="flex flex-col">
          <Link
            data-testid={`contact-table-row-name-${contact.id}`}
            to={`/contacts/${contact.id}`}
            className="text-sm font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] hover:text-brand-600 dark:hover:text-brand-400 transition-colors"
          >
            {contact.firstName} {contact.lastName}
          </Link>
          {contact.tags && contact.tags.length > 0 && (
            <div
              className="flex gap-1 mt-1"
              data-testid={`contact-table-row-tags-${contact.id}`}
            >
              {contact.tags?.map((tag) => (
                <Badge key={tag} variant="secondary" className="text-xs">
                  {tag}
                </Badge>
              ))}
            </div>
          )}
        </div>
      </div>
    </td>
  );
}

// Render editable cell for a field
function renderEditableFieldCell(props: EditableFieldCellProps): ReactElement {
  const { contact, index, fieldId, value, onUpdateField } = props;
  return (
    <td className="py-3 px-4">
      <EditableCell
        data-testid={`contact-table-row-${fieldId}-${contact.id}`}
        value={value}
        row={{ index, original: contact }}
        column={{ id: fieldId }}
        updateData={onUpdateField}
      />
    </td>
  );
}

// Render actions cell
function renderActionsCell(props: ActionsCellProps): ReactElement {
  const { contact, onDelete, onEnhance, onContactView } = props;
  return (
    <td className="py-3 px-4 text-right">
      <ContactTableActions
        data-testid={`contact-table-row-actions-${contact.id}`}
        contact={contact}
        onDelete={onDelete}
        onEnhance={onEnhance}
        onContactView={onContactView}
      />
    </td>
  );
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
      data-testid={`contact-table-row-${contact.id}`}
      className={cn(
        'transition-colors hover:bg-[var(--color-brand-50)] dark:hover:bg-[var(--color-brand-900)]/20',
        isSelected &&
          'bg-[var(--color-brand-100)] dark:bg-[var(--color-brand-900)]/20'
      )}
    >
      {renderCheckboxCell(contact, isSelected, onToggleSelection)}
      {renderPersonCell(contact)}
      {renderEditableFieldCell({
        contact,
        index,
        fieldId: 'lastName',
        value: contact.lastName || '',
        onUpdateField,
      })}
      {renderEditableFieldCell({
        contact,
        index,
        fieldId: 'firstName',
        value: contact.firstName || '',
        onUpdateField,
      })}
      {renderEditableFieldCell({
        contact,
        index,
        fieldId: 'email',
        value: getPrimaryEmail(contact),
        onUpdateField,
      })}
      {renderEditableFieldCell({
        contact,
        index,
        fieldId: 'phone',
        value: getPrimaryPhone(contact),
        onUpdateField,
      })}
      {renderEditableFieldCell({
        contact,
        index,
        fieldId: 'company',
        value: contact.company || '',
        onUpdateField,
      })}
      {renderActionsCell({ contact, onDelete, onEnhance, onContactView })}
    </tr>
  );
};
