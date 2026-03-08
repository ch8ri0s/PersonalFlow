// SPDX-License-Identifier: EUPL-1.2
/**
 * DuplicateListStates Components
 *
 * Accessible sub-components for rendering different states of the duplicate list:
 * - Error state with alert role
 * - Loading state with status role
 * - Empty state
 */

import React from 'react';
import { FaExclamationTriangle, FaCheck } from 'react-icons/fa';
import { useTranslation } from '../../../hooks';

interface DuplicateListErrorProps {
  error: string;
  onClearError: () => void;
}

/**
 * Error state for duplicate list with accessible alert pattern
 */
export const DuplicateListError: React.FC<DuplicateListErrorProps> = ({
  error,
  onClearError,
}) => {
  const { tDuplicates, tAccessibility, tCommon } = useTranslation();
  const headingId = 'duplicates-list-error-heading';

  return (
    <div
      className="rounded-lg border border-error-300 bg-error-50 p-4"
      role="alert"
      aria-labelledby={headingId}
      data-testid="duplicates-list-error-container"
    >
      <div className="flex items-start">
        <FaExclamationTriangle
          className="mt-0.5 h-5 w-5 text-error-600"
          aria-hidden="true"
        />
        <div className="ml-3 flex-1">
          <h3
            id={headingId}
            className="text-sm font-medium text-error-700"
            data-testid="duplicates-list-error-title"
          >
            {tDuplicates('list.errorLoading')}
          </h3>
          <p
            className="mt-1 text-sm text-error-700"
            data-testid="duplicates-list-error-message"
          >
            {error}
          </p>
          <button
            type="button"
            onClick={onClearError}
            className="mt-2 text-sm font-medium text-error-700 hover:text-error-700 focus:outline-none focus:ring-2 focus:ring-error-500 focus:ring-offset-2 rounded px-1"
            aria-label={tAccessibility('dismissError')}
            data-testid="duplicates-list-error-dismiss-button"
          >
            {tCommon('dismiss')}
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Loading state for duplicate list with accessible status
 */
export const DuplicateListLoading: React.FC = () => {
  const { tDuplicates } = useTranslation();

  return (
    <div
      className="flex h-48 items-center justify-center"
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-testid="duplicates-list-loading-spinner"
    >
      <div className="text-center">
        <div
          className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-current border-r-transparent"
          aria-hidden="true"
        />
        <p
          className="mt-4 text-sm text-muted-foreground"
          data-testid="duplicates-list-loading-text"
        >
          {tDuplicates('list.loadingDuplicates')}
        </p>
      </div>
    </div>
  );
};

/**
 * Empty state when no duplicates are found
 */
export const DuplicateListEmpty: React.FC = () => {
  const { tDuplicates } = useTranslation();
  const headingId = 'duplicates-list-empty-heading';
  const descriptionId = 'duplicates-list-empty-description';

  return (
    <section
      className="flex h-48 flex-col items-center justify-center rounded-md border border-dashed p-8 text-center"
      aria-labelledby={headingId}
      aria-describedby={descriptionId}
      data-testid="duplicates-list-empty-state"
    >
      <FaCheck
        className="h-12 w-12 text-muted-foreground mb-4"
        aria-hidden="true"
      />
      <h2
        id={headingId}
        className="text-lg font-medium"
        data-testid="duplicates-list-empty-title"
      >
        {tDuplicates('list.noDuplicatesFound')}
      </h2>
      <p
        id={descriptionId}
        className="text-sm text-muted-foreground mt-2"
        data-testid="duplicates-list-empty-description"
      >
        {tDuplicates('list.noDuplicatesDescription')}
      </p>
    </section>
  );
};
