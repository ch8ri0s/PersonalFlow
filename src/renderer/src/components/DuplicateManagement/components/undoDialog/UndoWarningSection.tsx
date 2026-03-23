// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from '../../../../hooks';

interface UndoWarningSectionProps {
  sourceEntityCount: number;
}

/**
 * Warning section displaying the consequences of undoing a merge operation
 */
export const UndoWarningSection: React.FC<UndoWarningSectionProps> = ({
  sourceEntityCount,
}) => {
  const { tDuplicates, tAccessibility } = useTranslation();

  return (
    <div
      className="p-3 rounded-lg bg-warning-50 border border-warning-200 text-sm text-warning-800"
      role="alert"
      aria-live="polite"
      data-testid="undo-warning-section"
    >
      <p className="font-medium" data-testid="undo-warning-title">
        {tDuplicates('undo.warningTitle')}
      </p>
      <ul
        className="mt-2 ml-4 list-disc space-y-1"
        aria-label={tAccessibility('undoConsequences')}
        data-testid="undo-warning-list"
      >
        <li>
          {tDuplicates('undo.restoreEntities', { count: sourceEntityCount })}
        </li>
        <li>{tDuplicates('undo.deleteMergedEntity')}</li>
        <li>{tDuplicates('undo.restoreRelationships')}</li>
      </ul>
    </div>
  );
};
