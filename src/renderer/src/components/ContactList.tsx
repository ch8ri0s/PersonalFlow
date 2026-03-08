// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines-per-function, complexity */
import React from 'react';
import { Link } from 'react-router-dom';
import {
  FaTrash,
  FaEdit,
  FaEnvelope,
  FaPhone,
  FaStickyNote,
  FaVideo,
} from 'react-icons/fa';
import { Contact } from '../types/contacts';
import { useDeleteConfirmation, useTranslation } from '../hooks';

interface ContactListProps {
  contacts?: Contact[];
  showActions?: boolean;
  onContactClick?: (contact: Contact) => void;
  onDeleteContact?: (contactId: string) => void;
  onEditContact?: (contact: Contact) => void;
}

const ContactList: React.FC<ContactListProps> = ({
  contacts = [],
  showActions = true,
  onContactClick,
  onDeleteContact,
  onEditContact,
}) => {
  const confirmDelete = useDeleteConfirmation();
  const { tContacts, tCommon } = useTranslation();

  const getDisplayName = (contact: Contact): string => {
    // Prefer displayName (from entity.name) over firstName/lastName
    if (
      contact.displayName &&
      contact.displayName !== tContacts('unnamedContact')
    ) {
      return contact.displayName;
    }
    // Fallback to firstName/lastName
    const fullName =
      `${contact.firstName || ''} ${contact.lastName || ''}`.trim();
    if (fullName) return fullName;

    // Fallback to primary email
    const primaryEmail =
      contact.emails?.find((e) => e.isPrimary)?.email ||
      contact.emails?.[0]?.email ||
      contact.email;
    if (primaryEmail) return primaryEmail;

    return tContacts('unnamedContact');
  };

  const handleDeleteClick = (contact: Contact) => {
    if (onDeleteContact) {
      confirmDelete({
        itemType: 'contact',
        itemName: getDisplayName(contact),
        onConfirm: () => onDeleteContact(contact.id),
      });
    }
  };

  if (!contacts || contacts.length === 0) {
    return (
      <div className="flex h-48 flex-col items-center justify-center rounded-md border border-dashed p-8 text-center">
        <p className="text-muted-foreground">{tCommon('noContactsFound')}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {contacts.map((contact) => (
        <div
          key={contact.id}
          className="rounded-lg border bg-card p-4 shadow-sm transition-colors hover:bg-muted/30"
          onClick={() => onContactClick && onContactClick(contact)}
        >
          <div className="mb-2">
            <h3 className="text-lg font-medium">
              <Link
                to={`/contacts/${contact.id}`}
                className="hover:text-primary hover:underline"
              >
                {getDisplayName(contact)}
              </Link>
            </h3>
            {contact.company && (
              <p className="text-sm text-muted-foreground">{contact.company}</p>
            )}
            {contact.jobTitle && (
              <p className="text-sm text-muted-foreground">
                {contact.jobTitle}
              </p>
            )}
          </div>

          <div className="space-y-1">
            {/* Email display with multi-field support */}
            {(contact.emails && contact.emails.length > 0) || contact.email ? (
              <div className="flex items-center text-sm">
                <span className="mr-2 inline-flex h-5 w-5 items-center justify-center text-muted-foreground">
                  <FaEnvelope className="h-3.5 w-3.5" />
                </span>
                {contact.emails && contact.emails.length > 0 ? (
                  <div className="flex items-center gap-2">
                    <a
                      href={`mailto:${contact.emails.find((e) => e.isPrimary)?.email || contact.emails[0]?.email}`}
                      className="text-primary hover:underline"
                    >
                      {contact.emails.find((e) => e.isPrimary)?.email ||
                        contact.emails[0]?.email}
                    </a>
                    {contact.emails.length > 1 && (
                      <span className="px-2 py-0.5 text-xs bg-info-100 text-info-700 dark:bg-info-700 dark:text-info-200 rounded-full">
                        +{contact.emails.length - 1} more
                      </span>
                    )}
                  </div>
                ) : (
                  <a
                    href={`mailto:${contact.email}`}
                    className="text-primary hover:underline"
                  >
                    {contact.email}
                  </a>
                )}
              </div>
            ) : null}

            {/* Phone display with multi-field support */}
            {(contact.phones && contact.phones.length > 0) || contact.phone ? (
              <div className="flex items-center text-sm">
                <span className="mr-2 inline-flex h-5 w-5 items-center justify-center text-muted-foreground">
                  <FaPhone className="h-3.5 w-3.5" />
                </span>
                {contact.phones && contact.phones.length > 0 ? (
                  <div className="flex items-center gap-2">
                    <a
                      href={`tel:${contact.phones.find((p) => p.isPrimary)?.phone || contact.phones[0]?.phone}`}
                      className="hover:underline"
                    >
                      {contact.phones.find((p) => p.isPrimary)?.phone ||
                        contact.phones[0]?.phone}
                    </a>
                    {contact.phones.length > 1 && (
                      <span className="px-2 py-0.5 text-xs bg-success-100 text-success-800 dark:bg-success-950 dark:text-success-300 rounded-full">
                        +{contact.phones.length - 1} more
                      </span>
                    )}
                    {contact.phones.some((p) => p.isWhatsapp) && (
                      <span className="px-2 py-0.5 text-xs bg-success-100 text-success-800 dark:bg-success-950 dark:text-success-300 rounded-full">
                        {tCommon('whatsApp')}
                      </span>
                    )}
                  </div>
                ) : (
                  <a href={`tel:${contact.phone}`} className="hover:underline">
                    {contact.phone}
                  </a>
                )}
              </div>
            ) : null}

            {/* Meeting IDs display */}
            {contact.meetingIds && contact.meetingIds.length > 0 && (
              <div className="flex items-center text-sm">
                <span className="mr-2 inline-flex h-5 w-5 items-center justify-center text-muted-foreground">
                  <FaVideo className="h-3.5 w-3.5" />
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs">
                    {contact.meetingIds.find((m) => m.isPrimary)?.meetingId ||
                      contact.meetingIds[0]?.meetingId}
                  </span>
                  <span className="px-2 py-0.5 text-xs bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200 rounded-full">
                    {contact.meetingIds.find((m) => m.isPrimary)?.platform ||
                      contact.meetingIds[0]?.platform}
                  </span>
                  {contact.meetingIds.length > 1 && (
                    <span className="px-2 py-0.5 text-xs bg-muted text-muted-foreground rounded-full">
                      +{contact.meetingIds.length - 1} more
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {showActions && (
            <div className="mt-4 flex items-center justify-end space-x-2 border-t pt-3">
              {onEditContact ? (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onEditContact(contact);
                  }}
                  className="inline-flex items-center rounded-md bg-muted px-2.5 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted/80"
                >
                  <FaEdit className="mr-1.5 h-3.5 w-3.5" />
                  {tCommon('edit')}
                </button>
              ) : (
                <Link
                  to={`/contacts/${contact.id}/edit`}
                  className="inline-flex items-center rounded-md bg-muted px-2.5 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted/80"
                >
                  <FaEdit className="mr-1.5 h-3.5 w-3.5" />
                  {tCommon('edit')}
                </Link>
              )}
              <Link
                to={`/contacts/${contact.id}/notes`}
                className="inline-flex items-center rounded-md bg-muted px-2.5 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted/80"
              >
                <FaStickyNote className="mr-1.5 h-3.5 w-3.5" />
                {tCommon('notes')}
              </Link>
              {onDeleteContact && (
                <button
                  className="inline-flex items-center rounded-md bg-destructive/10 px-2.5 py-1.5 text-sm font-medium text-destructive hover:bg-destructive/20"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteClick(contact);
                  }}
                >
                  <FaTrash className="mr-1.5 h-3.5 w-3.5" />
                  {tCommon('delete')}
                </button>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};

export default ContactList;
