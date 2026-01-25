import React from 'react';

interface FieldValueProps {
  value: unknown;
  isDifferent: boolean;
  isSelected?: boolean;
}

const getEmptyValueClass = (isSelected: boolean): string =>
  `italic text-sm ${isSelected ? 'text-muted-foreground/70' : 'text-muted-foreground'}`;

const getObjectValueClass = (isSelected: boolean): string =>
  `text-sm font-mono ${isSelected ? 'text-primary font-semibold' : ''}`;

const getStringValueClass = (
  isDifferent: boolean,
  isSelected: boolean
): string =>
  `text-sm ${isDifferent ? 'font-medium' : ''} ${isSelected ? 'text-primary font-semibold' : ''}`;

const isEmpty = (value: unknown): boolean =>
  value === null || value === undefined || value === '';

/**
 * Renders a field value with appropriate styling based on selection and difference state
 */
export const FieldValue: React.FC<FieldValueProps> = ({
  value,
  isDifferent,
  isSelected = false,
}) => {
  if (isEmpty(value)) {
    return <span className={getEmptyValueClass(isSelected)}>(empty)</span>;
  }

  if (typeof value === 'object') {
    return (
      <span className={getObjectValueClass(isSelected)}>
        {JSON.stringify(value)}
      </span>
    );
  }

  return (
    <span className={getStringValueClass(isDifferent, isSelected)}>
      {String(value)}
    </span>
  );
};
