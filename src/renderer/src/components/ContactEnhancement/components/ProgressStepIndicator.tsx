// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

interface ProgressStepIndicatorProps {
  status: 'waiting' | 'in-progress' | 'completed' | 'error';
  stepNumber: number;
  dataTestId: string;
}

export const ProgressStepIndicator: React.FC<ProgressStepIndicatorProps> = ({
  status,
  stepNumber,
  dataTestId,
}) => {
  if (status === 'completed') {
    return (
      <svg
        data-testid={`${dataTestId}-icon-completed`}
        xmlns="http://www.w3.org/2000/svg"
        className="step-icon completed"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <polyline points="20 6 9 17 4 12"></polyline>
      </svg>
    );
  }

  if (status === 'in-progress') {
    return (
      <svg
        data-testid={`${dataTestId}-icon-in-progress`}
        xmlns="http://www.w3.org/2000/svg"
        className="step-icon spinner"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="10"></circle>
        <path d="M12 6v6l4 2"></path>
      </svg>
    );
  }

  if (status === 'error') {
    return (
      <svg
        data-testid={`${dataTestId}-icon-error`}
        xmlns="http://www.w3.org/2000/svg"
        className="step-icon error"
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="10"></circle>
        <line x1="15" y1="9" x2="9"
y2="15"></line>
        <line x1="9" y1="9" x2="15"
y2="15"></line>
      </svg>
    );
  }

  return (
    <span data-testid={`${dataTestId}-number`} className="step-number">
      {stepNumber}
    </span>
  );
};
