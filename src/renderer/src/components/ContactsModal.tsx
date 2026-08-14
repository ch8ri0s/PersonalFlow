// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { companyClient } from '../ipc/clients';
import { logger } from '../utils/logger';
import { LoadingSpinner } from './LoadingSpinner';
import {
  X,
  User,
  Mail,
  Phone,
  Briefcase,
  ExternalLink,
  AlertCircle,
  Crown,
} from 'lucide-react';
import { LinkedInIcon } from './icons/LinkedInIcon';

import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '../ui';
import { Alert, AlertDescription } from '../ui';

interface Contact {
  id: string;
  first_name: string;
  last_name?: string;
  displayName?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  job_title?: string;
  linkedin?: string;
  avatar_url?: string;
  role?: string;
  start_date?: string;
  end_date?: string;
  is_primary: boolean;
  employment_created_at: string;
}

interface ContactsModalProps {
  companyId: string;
  companyName: string;
  isOpen: boolean;
  onClose: () => void;
}

const ContactsModal: React.FC<ContactsModalProps> = ({
  companyId,
  companyName,
  isOpen,
  onClose,
}) => {
  const navigate = useNavigate();
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadContacts = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const result = await companyClient.getContacts({ companyId });
      if (result.success && result.data) {
        setContacts(result.data as unknown as Contact[]);
      }
    } catch (error) {
      logger.error('Failed to load contacts:', { error });
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    if (isOpen && companyId) {
      void loadContacts();
    }
  }, [isOpen, companyId, loadContacts]);

  const handleContactClick = (contactId: string) => {
    navigate(`/contacts/${contactId}`);
    onClose();
  };

  const getContactInitials = (contact: Contact): string => {
    // Support both snake_case (backend) and camelCase (frontend)
    const firstName = (contact as any).first_name || contact.firstName || '';
    const lastName = (contact as any).last_name || contact.lastName || '';
    return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
  };

  const getContactDisplayName = (contact: Contact): string => {
    // Prefer displayName (from entity.name)
    if (contact.displayName && contact.displayName !== 'Unnamed Contact') {
      return contact.displayName;
    }
    // Support both snake_case (backend) and camelCase (frontend)
    const firstName = (contact as any).first_name || contact.firstName || '';
    const lastName = (contact as any).last_name || contact.lastName || '';
    return `${firstName} ${lastName}`.trim() || 'Unknown Contact';
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-w-2xl w-full max-h-[80vh] overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center justify-between">
            <div>
              <span>Contacts at {companyName}</span>
              <DialogDescription className="mt-1">
                {contacts.length} contact{contacts.length !== 1 ? 's' : ''}{' '}
                found
              </DialogDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={onClose}
              className="text-[var(--color-gray-400)] hover:text-[var(--color-gray-600)]"
            >
              <X className="h-5 w-5" />
            </Button>
          </DialogTitle>
        </DialogHeader>

        <div className="overflow-y-auto max-h-[60vh]">
          {isLoading && (
            <div className="flex justify-center items-center py-8">
              <LoadingSpinner size="sm" centered={false} />
              <span className="ml-2 text-muted-foreground">
                Loading contacts...
              </span>
            </div>
          )}

          {error && (
            <div className="p-6">
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  {error}
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={loadContacts}
                    className="ml-2"
                  >
                    Retry
                  </Button>
                </AlertDescription>
              </Alert>
            </div>
          )}

          {!isLoading && !error && contacts.length === 0 && (
            <div className="text-center py-8">
              <User className="mx-auto h-12 w-12 text-muted-foreground/50" />
              <h3 className="mt-2 text-sm font-semibold text-muted-foreground">
                No contacts found
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                No contacts are associated with this company.
              </p>
            </div>
          )}

          {!isLoading && !error && contacts.length > 0 && (
            <div className="divide-y divide-[var(--color-gray-200)] dark:divide-[var(--color-gray-700)]">
              {contacts.map((contact) => (
                <div
                  key={contact.id}
                  className="p-6 hover:bg-[var(--hover-bg)] dark:hover:bg-[var(--hover-bg-dark)] cursor-pointer transition-colors"
                  onClick={() => handleContactClick(contact.id)}
                >
                  <div className="flex items-start space-x-4">
                    <Avatar className="h-12 w-12">
                      {contact.avatar_url ? (
                        <AvatarImage
                          src={contact.avatar_url}
                          alt={getContactDisplayName(contact)}
                        />
                      ) : null}
                      <AvatarFallback className="bg-[var(--color-brand-100)] text-[var(--color-brand-600)] dark:bg-[var(--color-brand-900)] dark:text-[var(--color-brand-300)]">
                        {getContactInitials(contact)}
                      </AvatarFallback>
                    </Avatar>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center space-x-2">
                        <h3 className="text-sm font-medium text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)] truncate">
                          {getContactDisplayName(contact)}
                        </h3>
                        {contact.is_primary && (
                          <div title="Primary contact">
                            <Crown className="h-4 w-4 text-warning-600" />
                          </div>
                        )}
                      </div>

                      <div className="mt-1 space-y-1">
                        {contact.job_title && (
                          <div className="flex items-center text-sm text-[var(--color-gray-500)]">
                            <Briefcase className="h-3 w-3 mr-1" />
                            {contact.job_title}
                          </div>
                        )}

                        {contact.role && contact.role !== contact.job_title && (
                          <div className="text-xs text-[var(--color-gray-400)]">
                            Role: {contact.role}
                          </div>
                        )}

                        <div className="flex items-center space-x-4 text-sm text-[var(--color-gray-500)]">
                          {contact.email && (
                            <div className="flex items-center">
                              <Mail className="h-3 w-3 mr-1" />
                              <span className="truncate max-w-[200px]">
                                {contact.email}
                              </span>
                            </div>
                          )}

                          {contact.phone && (
                            <div className="flex items-center">
                              <Phone className="h-3 w-3 mr-1" />
                              {contact.phone}
                            </div>
                          )}
                        </div>

                        {contact.linkedin && (
                          <div className="flex items-center text-sm text-[var(--color-brand-600)] dark:text-[var(--color-brand-400)]">
                            <LinkedInIcon className="h-3 w-3 mr-1" />
                            <span className="truncate">LinkedIn Profile</span>
                            <ExternalLink className="h-3 w-3 ml-1" />
                          </div>
                        )}

                        {(contact.start_date || contact.end_date) && (
                          <div className="text-xs text-gray-400">
                            {contact.start_date &&
                              `Started: ${new Date(contact.start_date).toLocaleDateString()}`}
                            {contact.end_date &&
                              ` • Ended: ${new Date(contact.end_date).toLocaleDateString()}`}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex-shrink-0">
                      <ExternalLink className="h-4 w-4 text-[var(--color-gray-400)]" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default ContactsModal;
