/**
 * ContactInfoTab Component (Feature: 006-contact-details-page, 007-employment-notes-refactor)
 *
 * Displays contact information including:
 * - Contact methods (emails, phones, meeting IDs)
 * - Location
 * - Bio
 * - Tags
 * - Interaction timeline
 * - Metadata (created/updated dates)
 *
 * Note: Employment history has been moved to the Company tab (007-employment-notes-refactor)
 */

import React, { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin } from 'lucide-react';
import { Card, CardContent, CardHeader } from '../../../ui';
import { ContactMethodsList } from '../../ContactMethods';
import { InteractionTimeline } from '../../Interaction';
import { TagsDisplay } from '../components/TagsDisplay';
import type { Contact } from '../../../types/domain/contact';

interface ContactInfoTabProps {
  /** Contact data */
  contact: Contact;
  /** Contact ID for employment and interaction lookups */
  contactId: string;
  /** Optional callback when edit is requested */
  onEdit?: () => void;
  /** Optional callback when tags change */
  onTagsChange?: (tags: string[]) => void;
}

export const ContactInfoTab: React.FC<ContactInfoTabProps> = ({
  contact,
  contactId,
  onTagsChange,
}) => {
  const { t } = useTranslation();
  const [tags, setTags] = useState<string[]>(contact.tags || []);

  const handleTagsChange = useCallback((newTags: string[]) => {
    setTags(newTags);
    onTagsChange?.(newTags);
  }, [onTagsChange]);

  return (
    <div className="space-y-6" data-testid="contact-information-tab">
      {/* Contact Information Card */}
      <Card data-testid="contact-information-card">
        <CardHeader>
          <h2 className="text-lg font-semibold">{t('forms.contactInformation')}</h2>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Contact Methods (Emails, Phones & Video Platforms) */}
          <ContactMethodsList
            emails={contact.emails}
            phones={contact.phones}
            meetingIds={contact.meetingIds}
            legacyEmail={contact.email}
            legacyPhone={contact.phone}
            t={t}
            data-testid="contact-methods-list"
          />

          {/* Location */}
          {contact.location && (
            <div className="flex items-start space-x-3" data-testid="contact-location">
              <MapPin
                className="h-5 w-5 text-muted-foreground mt-0.5"
                aria-hidden="true"
              />
              <div>
                <p className="text-sm font-medium text-muted-foreground">
                  {t('companies.location')}
                </p>
                <p className="text-sm">{contact.location}</p>
              </div>
            </div>
          )}

          {/* Bio */}
          {contact.bio && (
            <div data-testid="contact-bio">
              <p className="text-sm font-medium text-muted-foreground mb-2">
                {t('contacts.bio')}
              </p>
              <p className="text-sm">{contact.bio}</p>
            </div>
          )}

          {/* Tags with add/remove capability */}
          <div data-testid="contact-tags-section">
            <TagsDisplay
              contactId={contactId}
              tags={tags}
              editable={true}
              onTagsChange={handleTagsChange}
              t={t}
            />
          </div>
        </CardContent>
      </Card>

      {/* Interaction Timeline */}
      <InteractionTimeline
        contactId={contactId}
        t={t}
        data-testid="contact-interaction-timeline"
      />

      {/* Metadata */}
      <Card data-testid="contact-metadata-card">
        <CardHeader>
          <h2 className="text-lg font-semibold">{t('contacts.metadata')}</h2>
        </CardHeader>
        <CardContent className="space-y-3">
          <div data-testid="contact-created-at">
            <p className="text-sm font-medium text-muted-foreground">
              {t('contacts.created')}
            </p>
            <p className="text-sm">
              {contact.createdAt
                ? new Date(contact.createdAt).toLocaleDateString()
                : 'Unknown'}
            </p>
          </div>
          <div data-testid="contact-updated-at">
            <p className="text-sm font-medium text-muted-foreground">
              {t('contacts.lastUpdated')}
            </p>
            <p className="text-sm">
              {contact.updatedAt
                ? new Date(contact.updatedAt).toLocaleDateString()
                : 'Unknown'}
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};
