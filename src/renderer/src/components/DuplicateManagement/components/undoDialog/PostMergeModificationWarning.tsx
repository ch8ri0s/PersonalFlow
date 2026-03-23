// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from '../../../../hooks';

interface PostMergeModificationWarningProps {
  modifiedFields?: string[];
}

/**
 * Warning section displayed when the merged entity was modified after the merge.
 * AC #4: User is warned that post-merge changes may be lost with changes summary.
 */
export const PostMergeModificationWarning: React.FC<
  PostMergeModificationWarningProps
> = ({ modifiedFields }) => {
  const { tDuplicates } = useTranslation();

  // Format field names for display (snake_case to Title Case)
  const formatFieldName = (field: string): string => {
    return field
      .split('_')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');
  };

  return (
    <div
      className="p-3 rounded-lg bg-orange-50 border border-orange-200 text-sm text-orange-800"
      role="alert"
      aria-live="polite"
      data-testid="post-merge-modification-warning"
    >
      <p className="font-medium">{tDuplicates('undo.postMergeWarningTitle')}</p>
      <p className="mt-1">{tDuplicates('undo.postMergeWarningDescription')}</p>
      {modifiedFields && modifiedFields.length > 0 && (
        <ul
          className="mt-2 ml-4 list-disc space-y-1"
          data-testid="modified-fields-list"
        >
          {modifiedFields.map((field) => (
            <li key={field}>{formatFieldName(field)}</li>
          ))}
        </ul>
      )}
    </div>
  );
};
