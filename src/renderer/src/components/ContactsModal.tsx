import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router';
import { logger } from '../utils/logger';
import { X, User, Mail, Phone, Briefcase, Linkedin, ExternalLink, Loader2, AlertCircle, Crown } from 'lucide-react';

import { Avatar, AvatarFallback, AvatarImage } from './ui/avatar';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Alert, AlertDescription } from './ui/alert';

interface Contact {
  id: string;
  first_name: string;
  last_name?: string;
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

  useEffect(() => {
    if (isOpen && companyId) {
      loadContacts();
    }
  }, [isOpen, companyId]);

  const loadContacts = async () => {
    setIsLoading(true);
    setError(null);
    try {
      if (window.api && window.api.invoke) {
        const contactsData = await window.api.invoke('company:getContactsByCompanyId', companyId);
        setContacts(contactsData);
      }
    } catch (error) {
      logger.error('Failed to load contacts:', { error });
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setIsLoading(false);
    }
  };

  const handleContactClick = (contactId: string) => {
    navigate(`/contacts/${contactId}`);
    onClose();
  };

  const getContactInitials = (contact: Contact): string => {
    const firstName = contact.first_name || '';
    const lastName = contact.last_name || '';
    return `${firstName.charAt(0)}${lastName.charAt(0)}`.toUpperCase();
  };

  const getContactDisplayName = (contact: Contact): string => {
    const firstName = contact.first_name || '';
    const lastName = contact.last_name || '';
    return `${firstName} ${lastName}`.trim() || 'Unknown Contact';
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white dark:bg-gray-900 rounded-lg shadow-lg max-w-2xl w-full max-h-[80vh] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-gray-200 dark:border-gray-700">
          <div>
            <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
              Contacts at {companyName}
            </h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {contacts.length} contact{contacts.length !== 1 ? 's' : ''} found
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>

        {/* Content */}
        <div className="overflow-y-auto max-h-[60vh]">
          {isLoading && (
            <div className="flex justify-center items-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              <span className="ml-2 text-muted-foreground">Loading contacts...</span>
            </div>
          )}

          {error && (
            <div className="p-6">
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  {error}
                  <Button variant="outline" size="sm" onClick={loadContacts} className="ml-2">
                    Retry
                  </Button>
                </AlertDescription>
              </Alert>
            </div>
          )}

          {!isLoading && !error && contacts.length === 0 && (
            <div className="text-center py-8">
              <User className="mx-auto h-12 w-12 text-muted-foreground/50" />
              <h3 className="mt-2 text-sm font-semibold text-muted-foreground">No contacts found</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                No contacts are associated with this company.
              </p>
            </div>
          )}

          {!isLoading && !error && contacts.length > 0 && (
            <div className="divide-y divide-gray-200 dark:divide-gray-700">
              {contacts.map((contact) => (
                <div
                  key={contact.id}
                  className="p-6 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer transition-colors"
                  onClick={() => handleContactClick(contact.id)}
                >
                  <div className="flex items-start space-x-4">
                    <Avatar className="h-12 w-12">
                      {contact.avatar_url ? (
                        <AvatarImage src={contact.avatar_url} alt={getContactDisplayName(contact)} />
                      ) : null}
                      <AvatarFallback className="bg-blue-100 text-blue-600 dark:bg-blue-900 dark:text-blue-300">
                        {getContactInitials(contact)}
                      </AvatarFallback>
                    </Avatar>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center space-x-2">
                        <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
                          {getContactDisplayName(contact)}
                        </h3>
                        {contact.is_primary && (
                          <div title="Primary contact">
                            <Crown className="h-4 w-4 text-yellow-500" />
                          </div>
                        )}
                      </div>

                      <div className="mt-1 space-y-1">
                        {contact.job_title && (
                          <div className="flex items-center text-sm text-gray-500 dark:text-gray-400">
                            <Briefcase className="h-3 w-3 mr-1" />
                            {contact.job_title}
                          </div>
                        )}

                        {contact.role && contact.role !== contact.job_title && (
                          <div className="text-xs text-gray-400">
                            Role: {contact.role}
                          </div>
                        )}

                        <div className="flex items-center space-x-4 text-sm text-gray-500 dark:text-gray-400">
                          {contact.email && (
                            <div className="flex items-center">
                              <Mail className="h-3 w-3 mr-1" />
                              <span className="truncate max-w-[200px]">{contact.email}</span>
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
                          <div className="flex items-center text-sm text-blue-600 dark:text-blue-400">
                            <Linkedin className="h-3 w-3 mr-1" />
                            <span className="truncate">LinkedIn Profile</span>
                            <ExternalLink className="h-3 w-3 ml-1" />
                          </div>
                        )}

                        {(contact.start_date || contact.end_date) && (
                          <div className="text-xs text-gray-400">
                            {contact.start_date && `Started: ${new Date(contact.start_date).toLocaleDateString()}`}
                            {contact.end_date && ` • Ended: ${new Date(contact.end_date).toLocaleDateString()}`}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex-shrink-0">
                      <ExternalLink className="h-4 w-4 text-gray-400" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end p-6 border-t border-gray-200 dark:border-gray-700">
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </div>
  );
};

export default ContactsModal; 