// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FieldDiffRow } from './components/FieldDiffRow';

interface ChangeHighlighterProps {
  original: any;
  enhanced: any;
  onFieldAccept?: (field: string, value: any) => void;
  onFieldReject?: (field: string) => void;
  acceptedFields?: Record<string, boolean>;
  rejectedFields?: Record<string, boolean>;
  'data-testid'?: string;
}

const getChangedFields = (enhanced: any, original: any): string[] => {
  return Object.keys(enhanced || {}).filter(
    (key) => enhanced[key] !== undefined && enhanced[key] !== original[key]
  );
};

export const ChangeHighlighter: React.FC<ChangeHighlighterProps> = ({
  original,
  enhanced,
  onFieldAccept,
  onFieldReject,
  acceptedFields = {},
  rejectedFields = {},
  'data-testid': dataTestId,
}) => {
  const changedFields = getChangedFields(enhanced, original);

  if (changedFields.length === 0) {
    const emptyTestId = dataTestId
      ? `${dataTestId}-empty`
      : 'change-highlighter-empty';
    return (
      <div data-testid={emptyTestId} className="no-changes">
        No suggested updates.
      </div>
    );
  }

  return (
    <div
      data-testid={dataTestId || 'change-highlighter'}
      className="change-highlighter"
    >
      {changedFields.map((field) => (
        <FieldDiffRow
          key={field}
          field={field}
          originalValue={original[field]}
          enhancedValue={enhanced[field]}
          accepted={acceptedFields[field]}
          rejected={rejectedFields[field]}
          onAccept={onFieldAccept}
          onReject={onFieldReject}
          dataTestId={dataTestId}
        />
      ))}
    </div>
  );
};
