// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.4 — the details an `add-contact` proposal carries beyond a
 * mailbox proposal's address and company, so the card shows everything
 * approval will write: every email (when there is more than the one the
 * secondary line shows), its phones, its job title (when the secondary line
 * already shows the email), its tags, its LinkedIn URL and an excerpt of its
 * note. Plain text only: the values came from an assistant.
 */
import { useTranslation } from 'react-i18next';
import {
  proposedEmail,
  proposedEmails,
  proposedJobTitle,
  proposedLinkedinUrl,
  proposedNoteExcerpt,
  proposedPhones,
  proposedTags,
} from './duplicate/proposalPayload';

export interface ContactProposalFieldsProps {
  payload: Record<string, unknown>;
}

interface FieldLine {
  key: string;
  text: string;
  className?: string;
}

function fieldLines(
  payload: Record<string, unknown>,
  t: (key: string, options?: Record<string, unknown>) => string
): FieldLine[] {
  const lines: FieldLine[] = [];
  const emails = proposedEmails(payload);
  if (emails.length > 1) {
    lines.push({
      key: 'emails',
      text: t('suggestions.proposalFields.emails', {
        count: emails.length,
        emails: emails.join(', '),
      }),
    });
  }
  const phones = proposedPhones(payload);
  if (phones.length > 0) {
    lines.push({
      key: 'phones',
      text: t('suggestions.proposalFields.phones', {
        count: phones.length,
        phones: phones.join(', '),
      }),
    });
  }
  // Without an email, the secondary line already shows the job title.
  const jobTitle = proposedEmail(payload) ? proposedJobTitle(payload) : null;
  if (jobTitle) {
    lines.push({
      key: 'job-title',
      text: t('suggestions.proposalFields.jobTitle', { title: jobTitle }),
    });
  }
  const tags = proposedTags(payload);
  if (tags.length > 0) {
    lines.push({
      key: 'tags',
      text: t('suggestions.proposalFields.tags', { tags: tags.join(', ') }),
    });
  }
  const linkedin = proposedLinkedinUrl(payload);
  if (linkedin) {
    lines.push({
      key: 'linkedin',
      text: t('suggestions.proposalFields.linkedin', { url: linkedin }),
    });
  }
  const note = proposedNoteExcerpt(payload);
  if (note) {
    lines.push({
      key: 'note',
      text: t('suggestions.proposalFields.note', { excerpt: note }),
      className: 'italic',
    });
  }
  return lines;
}

export const ContactProposalFields = ({
  payload,
}: ContactProposalFieldsProps) => {
  const { t } = useTranslation();
  const lines = fieldLines(payload, t);
  if (lines.length === 0) return null;

  return (
    <ul
      className="text-sm text-muted-foreground"
      aria-label={t('suggestions.proposalFields.label')}
      data-testid="suggestion-proposal-fields"
    >
      {lines.map((line) => (
        <li
          key={line.key}
          className={line.className}
          data-testid={`suggestion-${line.key}`}
        >
          {line.text}
        </li>
      ))}
    </ul>
  );
};
