// SPDX-License-Identifier: EUPL-1.2
/**
 * ContactInfoTab Component (Feature: 006-contact-details-page, 007-employment-notes-refactor)
 *
 * Displays contact information including:
 * - Contact methods (emails, phones, meeting IDs)
 * - Job title (inline editable)
 * - Location (inline editable)
 * - Bio (inline editable)
 * - Tags
 * - Metadata (created/updated dates)
 *
 * Note: Employment history has been moved to the Company tab (007-employment-notes-refactor)
 */

import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin, FileText, Briefcase } from 'lucide-react';
import { ContactMethodsList } from '../../ContactMethods';
import { TagsDisplay } from '../components/TagsDisplay';
import { EntityInfoField } from '../../shared/EntityInfoField';
import { EntityInfoSection } from '../../shared/EntityInfoSection';
import { EntityMetadataCard } from '../../shared/EntityMetadataCard';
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

  // Initialize inline edit hook for field updates
  const { updateField } = useContactInlineEdit({
    contact,
    setContact,
  });

  const handleTagsChange = useCallback(
    (newTags: string[]) => {
      // Update the contact state in the parent so tags stay in sync
      setContact((prev) => (prev ? { ...prev, tags: newTags } : prev));
      onTagsChange?.(newTags);
    },
    [setContact, onTagsChange]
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
      <EntityInfoSection
        title={t('forms.contactInformation')}
        data-testid="contact-information-card"
      >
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

        {/* Job Title - Inline Editable */}
        <EntityInfoField
          icon={Briefcase}
          label={t('contacts.jobTitle')}
          value={contact.jobTitle || contact.position || ''}
          onSave={handleFieldSave('jobTitle')}
          placeholder={t('contacts.addJobTitle', 'Add job title...')}
          allowEmpty={true}
          data-testid="contact-job-title"
        />

        {/* Location - Inline Editable */}
        <EntityInfoField
          icon={MapPin}
          label={t('companies.location')}
          value={contact.location || ''}
          onSave={handleFieldSave('location')}
          placeholder={t('contacts.addLocation', 'Add location...')}
          allowEmpty={true}
          data-testid="contact-location"
        />

        {/* Bio - Inline Editable */}
        <EntityInfoField
          icon={FileText}
          label={t('contacts.bio')}
          value={contact.bio || ''}
          onSave={handleFieldSave('bio')}
          placeholder={t('contacts.addBio', 'Add a bio...')}
          type="textarea"
          allowEmpty={true}
          data-testid="contact-bio"
        />

        {/* Tags with add/remove capability */}
        <div data-testid="contact-tags-section">
          <TagsDisplay
            contactId={contactId}
            tags={contact.tags || []}
            editable={true}
            onTagsChange={handleTagsChange}
            t={t}
          />
        </div>
      </EntityInfoSection>

      {/* Metadata */}
      <EntityMetadataCard
        createdAt={contact.createdAt}
        updatedAt={contact.updatedAt}
        data-testid="contact-metadata-card"
      />
    </div>
  );
};
