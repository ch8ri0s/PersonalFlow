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
 * - Relationships with other contacts (Story 95.2)
 * - "How can I reach {name}?" intro paths (Story 95.4)
 * - Metadata (created/updated dates)
 *
 * Note: Employment history has been moved to the Company tab (007-employment-notes-refactor)
 */

import React, { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MapPin, FileText, Briefcase } from 'lucide-react';
import { ContactMethodsList } from '../../ContactMethods';
import { TagsDisplay } from '../components/TagsDisplay';
import { EntityInfoField } from '../../shared/EntityInfoField';
import { EntityInfoSection } from '../../shared/EntityInfoSection';
import { EntityMetadataCard } from '../../shared/EntityMetadataCard';
import { ContactRelationshipsCard } from '../relationships/ContactRelationshipsCard';
import { IntroPathCard } from '../introPaths/IntroPathCard';
import { useContactInlineEdit } from '../../../hooks/contacts/useContactInlineEdit';
import { useToast } from '../../../hooks/app/useToast';
import { contactEntityClient } from '../../../ipc/clients';
import { logger } from '../../../utils/logger';
import type { Contact } from '../../../types/domain/contact';

/**
 * Inline fields whose save can change a profile gap (49.1: the role half of
 * `incomplete_role` / `missing_company_relation`). Location and bio cannot,
 * and their own `kg:change` already reaches the panel.
 */
const GAP_RELEVANT_FIELDS: ReadonlySet<string> = new Set(['jobTitle']);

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
  /** Optional callback after a gap-relevant inline save completes (Story 49.3 gap refetch) */
  onFieldSaved?: () => void;
}

export const ContactInfoTab: React.FC<ContactInfoTabProps> = ({
  contact,
  setContact,
  contactId,
  onTagsChange,
  onFieldSaved,
}) => {
  const { t } = useTranslation();
  const toast = useToast();
  const [isVerifying, setIsVerifying] = useState(false);

  // Initialize inline edit hook for field updates
  const { updateField } = useContactInlineEdit({
    contact,
    setContact,
  });

  // Story 55.1: explicit "mark verified" — stamps last_verified_at without
  // changing any field. Updates local state so the UI reflects the new
  // freshness immediately; the backend also broadcasts kg:change for other
  // open views.
  const handleMarkVerified = useCallback(async () => {
    setIsVerifying(true);
    try {
      const result = await contactEntityClient.markVerified({ id: contactId });
      if (result.success && result.data) {
        const { lastVerifiedAt } = result.data;
        setContact((prev) => (prev ? { ...prev, lastVerifiedAt } : prev));
        toast.success(
          t('contacts.markVerifiedSuccess', 'Contact marked as verified')
        );
      } else {
        toast.error(
          t('contacts.markVerifiedError', 'Could not mark contact verified')
        );
      }
    } catch (error) {
      logger.error('Failed to mark contact verified', error as Error);
      toast.error(
        t('contacts.markVerifiedError', 'Could not mark contact verified')
      );
    } finally {
      setIsVerifying(false);
    }
  }, [contactId, setContact, toast, t]);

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
      if (GAP_RELEVANT_FIELDS.has(fieldName)) onFieldSaved?.();
    },
    [updateField, onFieldSaved]
  );

  const name =
    contact.displayName ||
    `${contact.firstName ?? ''} ${contact.lastName ?? ''}`.trim() ||
    t('contacts.relationships.unnamed');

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

      {/* Relationships with other contacts (Story 95.2) */}
      <ContactRelationshipsCard contactId={contactId} contactName={name} />

      {/* "How can I reach {name}?" (Story 95.4) — keyed: never another contact's paths */}
      <IntroPathCard
        key={contactId}
        target={{ kind: 'contact', id: contactId, name }}
      />

      {/* Metadata */}
      <EntityMetadataCard
        createdAt={contact.createdAt}
        updatedAt={contact.updatedAt}
        lastVerifiedAt={contact.lastVerifiedAt}
        onMarkVerified={handleMarkVerified}
        isVerifying={isVerifying}
        data-testid="contact-metadata-card"
      />
    </div>
  );
};
