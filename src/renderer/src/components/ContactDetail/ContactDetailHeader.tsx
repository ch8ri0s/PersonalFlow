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
    <div className="p-4 bg-white dark:bg-gray-900">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Link
            to="/contacts"
            className="text-gray-600 hover:bg-brand-50 dark:text-gray-400 dark:hover:bg-brand-900/30 p-1 rounded-md"
            title="Back to contacts"
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h1 className="text-lg font-semibold text-gray-900 dark:text-white">
            {contact.first_name && contact.last_name
              ? `${contact.first_name} ${contact.last_name}`
              : contact.first_name || contact.last_name || 'Unnamed Contact'}
          </h1>
        </div>

        <div className="flex items-center gap-1">
          {/* Contact Navigation */}
          <button
            onClick={handlePrevContact}
            disabled={isNavigationDisabled || currentContactIndex <= 0}
            className="text-gray-800 dark:text-gray-200 h-8 w-8 inline-flex items-center justify-center rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40"
            title="Previous contact"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          {currentContactIndex >= 0 && totalContacts > 0 ? (
            <span className="text-xs text-gray-600 dark:text-gray-400 min-w-[3rem] text-center">
              {currentContactIndex + 1} / {totalContacts}
            </span>
          ) : (
            <span className="text-xs text-red-500 dark:text-red-400 min-w-[8rem] text-center">
              Not in list
            </span>
          )}

          <button
            onClick={handleNextContact}
            disabled={
              isNavigationDisabled || currentContactIndex >= totalContacts - 1
            }
            className="text-gray-800 dark:text-gray-200 h-8 w-8 inline-flex items-center justify-center rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 disabled:opacity-40"
            title="Next contact"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default ContactDetailHeader;
