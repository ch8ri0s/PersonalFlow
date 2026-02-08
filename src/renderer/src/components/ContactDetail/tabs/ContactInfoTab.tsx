/**
 * ContactInfoTab Component (Feature: 006-contact-details-page, 007-employment-notes-refactor)
 *
 * Displays contact information including:
 * - Contact methods (emails, phones, meeting IDs)
 * - Location (inline editable)
 * - Bio (inline editable)
 * - Tags
 * - Interaction timeline
 * - Metadata (created/updated dates)
 *
 * Note: Employment history has been moved to the Company tab (007-employment-notes-refactor)
 */

import React, { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin, FileText } from 'lucide-react';
import { Card, CardContent, CardHeader } from '../../../ui';
import { ContactMethodsList } from '../../ContactMethods';
import { InteractionTimeline } from '../../Interaction';
import { TagsDisplay } from '../components/TagsDisplay';
import { InlineEditField } from '../../shared/InlineEditField';
import { useContactInlineEdit } from '../../../hooks/contacts/useContactInlineEdit';
import type { Contact } from '../../../types/domain/contact';

interface ContactInfoTabProps {
  /** Contact data */
  contact: Contact;
  /** State setter to update contact in parent component (for inline editing) */
  setContact: React.Dispatch<React.SetStateAction<Contact | null>>;
  /** Contact ID for employment and interaction lookups */
  contactId: string;
  /** Optional callback when edit is requested */
  onEdit?: () => void;
  /** Optional callback when tags change */
  onTagsChange?: (tags: string[]) => void;
}

export const ContactInfoTab: React.FC<ContactInfoTabProps> = ({
  contact,
  setContact,
  contactId,
  onTagsChange,
}) => {
  const { t } = useTranslation();
  const [tags, setTags] = useState<string[]>(contact.tags || []);

  // Initialize inline edit hook for field updates
  const { updateField } = useContactInlineEdit({
    contact,
    setContact,
  });

  const handleTagsChange = useCallback(
    (newTags: string[]) => {
      setTags(newTags);
      onTagsChange?.(newTags);
    },
    [onTagsChange]
  );

  // Create save handler for inline fields
  const handleFieldSave = useCallback(
    (fieldName: string) => async (value: string) => {
      await updateField(fieldName, value);
    },
    [updateField]
  );

  return (
    <div className="space-y-6" data-testid="contact-information-tab">
      {/* Contact Information Card */}
      <Card data-testid="contact-information-card">
        <CardHeader>
          <h2 className="text-lg font-semibold">
            {t('forms.contactInformation')}
          </h2>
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

          {/* Location - Inline Editable */}
          <div
            className="flex items-start space-x-3"
            data-testid="contact-location"
          >
            <MapPin
              className="h-5 w-5 text-muted-foreground mt-0.5"
              aria-hidden="true"
            />
            <div className="flex-1">
              <p className="text-sm font-medium text-muted-foreground">
                {t('companies.location')}
              </p>
              <InlineEditField
                value={contact.location || ''}
                onSave={handleFieldSave('location')}
                placeholder={t('contacts.addLocation', 'Add location...')}
                allowEmpty={true}
                aria-label={t('companies.location')}
                data-testid="contact-location-field"
              />
            </div>
          </div>

          {/* Bio - Inline Editable */}
          <div className="flex items-start space-x-3" data-testid="contact-bio">
            <FileText
              className="h-5 w-5 text-muted-foreground mt-0.5"
              aria-hidden="true"
            />
            <div className="flex-1">
              <p className="text-sm font-medium text-muted-foreground">
                {t('contacts.bio')}
              </p>
              <InlineEditField
                value={contact.bio || ''}
                onSave={handleFieldSave('bio')}
                placeholder={t('contacts.addBio', 'Add a bio...')}
                type="textarea"
                allowEmpty={true}
                aria-label={t('contacts.bio')}
                data-testid="contact-bio-field"
              />
            </div>
          </div>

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
