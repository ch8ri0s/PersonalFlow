/**
 * Contact Detail Header Component
 * Handles navigation, title, and header actions
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Contact } from '../../types/contacts';

interface ContactDetailHeaderProps {
  contact: Contact;
  currentContactIndex: number;
  totalContacts: number;
  onNavigateContact: (direction: 'prev' | 'next') => void;
  isNavigationDisabled: boolean;
}

export const ContactDetailHeader: React.FC<ContactDetailHeaderProps> = ({
  contact,
  currentContactIndex,
  totalContacts,
  onNavigateContact,
  isNavigationDisabled,
}) => {
  const handlePrevContact = () => {
    if (!isNavigationDisabled && currentContactIndex > 0) {
      onNavigateContact('prev');
    }
  };

  const handleNextContact = () => {
    if (!isNavigationDisabled && currentContactIndex < totalContacts - 1) {
      onNavigateContact('next');
    }
  };

  return (
    <div className="p-4 bg-[var(--surface-default)]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Link
            to="/contacts"
            className="text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] hover:bg-[var(--color-brand-50)] dark:hover:bg-[var(--color-brand-900)]/20 p-1 rounded-md transition-colors"
            title="Back to contacts"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h1 className="text-[15px] font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]">
            {contact.first_name && contact.last_name
              ? `${contact.first_name} ${contact.last_name}`
              : contact.first_name || contact.last_name || 'Unnamed Contact'}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {/* Contact Navigation as bare chevrons */}
          <span
            role="button"
            aria-label="Previous contact"
            onClick={handlePrevContact}
            className={`inline-flex items-center justify-center p-1 text-[var(--color-gray-600)] dark:text-[var(--color-gray-300)] hover:text-[var(--color-brand-700)] dark:hover:text-[var(--color-brand-300)] transition-colors ${
              isNavigationDisabled || currentContactIndex <= 0
                ? 'opacity-30 pointer-events-none'
                : 'cursor-pointer'
            }`}
            title="Previous contact"
          >
            <ChevronLeft className="h-5 w-5" />
          </span>

          {currentContactIndex >= 0 && totalContacts > 0 ? (
            <span className="text-xs text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)]">
              {currentContactIndex + 1} / {totalContacts}
            </span>
          ) : (
            <span className="text-xs text-[var(--color-red-600)] dark:text-[var(--color-red-400)]">
              Not in list
            </span>
          )}

          <span
            role="button"
            aria-label="Next contact"
            onClick={handleNextContact}
            className={`inline-flex items-center justify-center p-1 text-[var(--color-gray-600)] dark:text-[var(--color-gray-300)] hover:text-[var(--color-brand-700)] dark:hover:text-[var(--color-brand-300)] transition-colors ${
              isNavigationDisabled || currentContactIndex >= totalContacts - 1
                ? 'opacity-30 pointer-events-none'
                : 'cursor-pointer'
            }`}
            title="Next contact"
          >
            <ChevronRight className="h-5 w-5" />
          </span>
        </div>
      </div>
    </div>
  );
};

export default ContactDetailHeader;
