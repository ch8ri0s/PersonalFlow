// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.2 — the flag on a contact proposal that may already be a contact:
 * "Possible duplicate of {name}" and its three actions.
 *
 * - **Open existing** navigates to `/contacts/:id`.
 * - **Keep as new** approves the proposal as a new contact (the existing
 *   approve path).
 * - **Merge into existing** opens the field-by-field review; nothing merges
 *   until the user confirms there.
 *
 * The name is resolved at render time from the entity id. When that contact
 * no longer exists the line reads "an existing contact" and Open existing and
 * Merge are disabled.
 */
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button } from '../../../ui/shadcn/button';
import type { Suggestion } from '../../../hooks/ai/useSuggestions';
import { useDuplicateTarget } from './useDuplicateTarget';
import { ProposalMergeDialog } from './ProposalMergeDialog';

export interface DuplicateFlagProps {
  suggestion: Suggestion;
  /** The existing contact's id (`payload.possible_duplicate_of`). */
  targetId: string;
  onKeepAsNew: (id: string) => void;
  isProcessing?: boolean;
}

export const DuplicateFlag = ({
  suggestion,
  targetId,
  onKeepAsNew,
  isProcessing = false,
}: DuplicateFlagProps) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const state = useDuplicateTarget(targetId);
  const [mergeOpen, setMergeOpen] = useState(false);
  const target = state.status === 'found' ? state.target : null;
  const name = target?.name || t('suggestions.duplicate.unknownContact');

  return (
    <div className="mt-2 space-y-2" data-testid="duplicate-flag">
      <p className="text-sm font-medium text-warning-700 dark:text-warning-300">
        {state.status === 'loading'
          ? t('suggestions.duplicate.checking')
          : t('suggestions.duplicate.flag', { name })}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate(`/contacts/${targetId}`)}
          disabled={!target}
        >
          {t('suggestions.duplicate.openExisting')}
        </Button>
        <Button
          variant="default"
          size="sm"
          onClick={() => onKeepAsNew(suggestion.id)}
          disabled={isProcessing}
        >
          {t('suggestions.duplicate.keepAsNew')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => setMergeOpen(true)}
          disabled={!target || isProcessing}
        >
          {t('suggestions.duplicate.mergeIntoExisting')}
        </Button>
      </div>
      {target && mergeOpen && (
        <ProposalMergeDialog
          open={mergeOpen}
          onOpenChange={setMergeOpen}
          suggestion={suggestion}
          target={target}
        />
      )}
    </div>
  );
};
