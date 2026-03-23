// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

interface FieldDiffActionsProps {
  field: string;
  enhancedValue: any;
  accepted: boolean;
  rejected: boolean;
  onAccept?: (field: string, value: any) => void;
  onReject?: (field: string) => void;
  getTestId: (suffix: string) => string;
}

export const FieldDiffActions: React.FC<FieldDiffActionsProps> = ({
  field,
  enhancedValue,
  accepted,
  rejected,
  onAccept,
  onReject,
  getTestId,
}) => {
  const showActions = !accepted && !rejected;

  if (showActions) {
    return (
      <>
        <button
          data-testid={getTestId(`field-${field}-accept`)}
          className="btn-accept ml-2 text-success-600 hover:underline"
          onClick={() => onAccept?.(field, enhancedValue)}
        >
          Accept
        </button>
        <button
          data-testid={getTestId(`field-${field}-reject`)}
          className="btn-reject ml-1 text-error-500 hover:underline"
          onClick={() => onReject?.(field)}
        >
          Reject
        </button>
      </>
    );
  }

  if (accepted) {
    return (
      <span
        data-testid={getTestId(`field-${field}-status-accepted`)}
        className="accepted-label text-success-600 ml-2"
      >
        Accepted
      </span>
    );
  }

  if (rejected) {
    return (
      <span
        data-testid={getTestId(`field-${field}-status-rejected`)}
        className="rejected-label text-error-500 ml-2"
      >
        Rejected
      </span>
    );
  }

  return null;
};
