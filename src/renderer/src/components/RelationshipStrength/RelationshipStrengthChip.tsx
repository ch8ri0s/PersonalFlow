// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from 'react-i18next';
import { Popover, PopoverContent, PopoverTrigger } from '../../ui';
import { useRelationshipStrength } from '../../hooks/domain/useRelationshipStrength';
import { StrengthBadge } from './StrengthBadge';
import { buildStrengthReasons } from './strengthReasons';

export interface RelationshipStrengthChipProps {
  contactId: string;
}

/**
 * Story 11.2: ContactDetail header chip. Shows the band + score; opening it
 * lists the reasons (last interaction, interactions this year, channel mix,
 * shared meetings) and offers a manual recompute. Renders nothing until the
 * background scheduler (or a recompute) has stored a score for the contact.
 */
export const RelationshipStrengthChip: React.FC<
  RelationshipStrengthChipProps
> = ({ contactId }) => {
  const { t } = useTranslation();
  const { strength, recompute } = useRelationshipStrength(contactId);
  if (!strength) return null;

  const band = t(`relationshipStrength.bands.${strength.band}`);
  const reasons = buildStrengthReasons(strength, t);

  return (
    <Popover>
      <PopoverTrigger
        data-testid="strength-chip-trigger"
        aria-haspopup="dialog"
        aria-label={t('relationshipStrength.chipAria', {
          score: strength.score,
          band,
        })}
        className="inline-flex cursor-pointer rounded-full border border-border px-2 py-0.5 focus-visible:outline focus-visible:outline-2"
      >
        <StrengthBadge strength={strength} />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3">
        <p className="text-sm font-medium">
          {t('relationshipStrength.reasonsTitle')}
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-muted-foreground">
          {reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
        <button
          type="button"
          className="mt-3 text-sm underline"
          onClick={() => void recompute()}
        >
          {t('relationshipStrength.recompute')}
        </button>
      </PopoverContent>
    </Popover>
  );
};
