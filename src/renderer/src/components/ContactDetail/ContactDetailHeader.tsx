/**
 * Contact Detail Header Component
 * Handles navigation, title, and header actions
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation();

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
    <div className="p-4 bg-background">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Link
            to="/contacts"
            className="text-muted-foreground hover:bg-blue-accent p-1 rounded-md transition-colors"
            title={t('contacts.backToContacts')}
          >
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h1 className="text-[15px] font-medium text-foreground">
            {contact.firstName && contact.lastName
              ? `${contact.firstName} ${contact.lastName}`
              : contact.firstName || contact.lastName || t('contacts.unnamedContact')}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {/* Contact Navigation as bare chevrons */}
          <span
            role="button"
            aria-label={t('contacts.previousContact')}
            onClick={handlePrevContact}
            className={`inline-flex items-center justify-center p-1 text-muted-foreground hover:text-blue-primary transition-colors ${
              isNavigationDisabled || currentContactIndex <= 0
                ? 'opacity-30 pointer-events-none'
                : 'cursor-pointer'
            }`}
            title={t('contacts.previousContact')}
          >
            <ChevronLeft className="h-5 w-5" />
          </span>

          {currentContactIndex >= 0 && totalContacts > 0 ? (
            <span className="text-xs text-muted-foreground">
              {currentContactIndex + 1} / {totalContacts}
            </span>
          ) : (
            <span className="text-xs text-red-600">
              Not in list
            </span>
          )}

          <span
            role="button"
            aria-label={t('contacts.nextContact')}
            onClick={handleNextContact}
            className={`inline-flex items-center justify-center p-1 text-muted-foreground hover:text-blue-primary transition-colors ${
              isNavigationDisabled || currentContactIndex >= totalContacts - 1
                ? 'opacity-30 pointer-events-none'
                : 'cursor-pointer'
            }`}
            title={t('contacts.nextContact')}
          >
            <ChevronRight className="h-5 w-5" />
          </span>
        </div>
      </div>
    </div>
  );
};

export default ContactDetailHeader;
