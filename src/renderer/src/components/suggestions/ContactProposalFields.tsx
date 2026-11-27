// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.4 — the details an `add-contact` proposal carries beyond a
 * mailbox proposal's address and company: its phones, its job title (when
 * the card's secondary line already shows the email) and an excerpt of its
 * note. Plain text only: the values came from an assistant.
 */
import { useTranslation } from 'react-i18next';
import {
  proposedEmail,
  proposedJobTitle,
  proposedNoteExcerpt,
  proposedPhones,
} from './duplicate/proposalPayload';

export interface ContactProposalFieldsProps {
  payload: Record<string, unknown>;
}

export const ContactProposalFields = ({
  payload,
}: ContactProposalFieldsProps) => {
  const { t } = useTranslation();
  const phones = proposedPhones(payload);
  // Without an email, the secondary line already shows the job title.
  const jobTitle = proposedEmail(payload) ? proposedJobTitle(payload) : null;
  const note = proposedNoteExcerpt(payload);
  if (phones.length === 0 && !jobTitle && !note) return null;

  return (
    <ul
      className="text-sm text-muted-foreground"
      aria-label={t('suggestions.proposalFields.label')}
      data-testid="suggestion-proposal-fields"
    >
      {phones.length > 0 && (
        <li data-testid="suggestion-phones">
          {t('suggestions.proposalFields.phones', {
            phones: phones.join(', '),
          })}
        </li>
      )}
      {jobTitle && (
        <li data-testid="suggestion-job-title">
          {t('suggestions.proposalFields.jobTitle', { title: jobTitle })}
        </li>
      )}
      {note && (
        <li className="italic" data-testid="suggestion-note">
          {t('suggestions.proposalFields.note', { excerpt: note })}
        </li>
      )}
    </ul>
  );
};
