// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Building2 } from 'lucide-react';

import { Button } from '../../ui';
import { LoadingSpinner } from '../LoadingSpinner';

export const CompaniesTableLoading: React.FC = () => (
  <div
    className="flex items-center justify-center h-64"
    data-testid="virtualized-companies-table-loading"
    role="status"
    aria-live="polite"
    aria-busy="true"
  >
    <div className="text-center">
      <LoadingSpinner size="md" centered={false} decorative />
      <p className="text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] mt-4">
        Loading companies...
      </p>
    </div>
  </div>
);

interface CompaniesTableErrorProps {
  error: string;
  onRetry?: () => void;
}

export const CompaniesTableError: React.FC<CompaniesTableErrorProps> = ({
  error,
  onRetry,
}) => (
  <div
    className="flex items-center justify-center h-64"
    data-testid="virtualized-companies-table-error"
    role="alert"
    aria-live="assertive"
  >
    <div className="text-center">
      <Building2
        className="h-12 w-12 text-[var(--color-gray-400)] mx-auto mb-4"
        aria-hidden="true"
      />
      <p className="text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] mb-4">
        Failed to load companies
      </p>
      <p
        className="text-sm text-[var(--color-error-600)] dark:text-[var(--color-error-400)] mb-4"
        data-testid="virtualized-companies-table-error-message"
      >
        {error}
      </p>
      {onRetry && (
        <Button
          onClick={onRetry}
          variant="outline"
          data-testid="virtualized-companies-table-retry"
        >
          Try Again
        </Button>
      )}
    </div>
  </div>
);
