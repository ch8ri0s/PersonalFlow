// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { useTranslation } from '../hooks';

interface ErrorMessageProps {
  message: string;
  'data-testid'?: string;
}

export const ErrorMessage: React.FC<ErrorMessageProps> = ({
  message,
  'data-testid': dataTestId,
}) => {
  const { tErrors } = useTranslation();

  return (
    <div
      className="bg-error-100 border border-error-300 text-error-700 px-4 py-3 rounded relative"
      role="alert"
      data-testid={dataTestId || 'error-message'}
    >
      <strong
        className="font-bold"
        data-testid={dataTestId ? `${dataTestId}-label` : 'error-message-label'}
      >
        {tErrors('error')}
      </strong>
      <span
        className="block sm:inline"
        data-testid={dataTestId ? `${dataTestId}-text` : 'error-message-text'}
      >
        {' '}
        {message}
      </span>
    </div>
  );
};
