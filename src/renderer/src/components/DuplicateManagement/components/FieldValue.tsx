// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

interface FieldValueProps {
  value: unknown;
  isDifferent: boolean;
  isSelected?: boolean;
}

const getEmptyValueClass = (isSelected: boolean): string =>
  `italic text-sm ${isSelected ? 'text-muted-foreground/70' : 'text-muted-foreground'}`;

const getStringValueClass = (
  isDifferent: boolean,
  isSelected: boolean
): string =>
  `text-sm ${isDifferent ? 'font-medium' : ''} ${isSelected ? 'text-primary font-semibold' : ''}`;

const isEmpty = (value: unknown): boolean =>
  value === null || value === undefined || value === '';

const isEmptyArray = (value: unknown): boolean =>
  Array.isArray(value) && value.length === 0;

/**
 * Format an email object for display: "roger@rolex.com (work, primary)"
 * Exported for reuse by MergeReviewPanel's per-value star-pick chips, which
 * need to format a single array item rather than the whole array.
 */
export const formatEmail = (email: Record<string, unknown>): string => {
  const address = String(email.address || email.value || '');
  const tags: string[] = [];
  if (email.type) tags.push(String(email.type));
  if (email.is_primary) tags.push('primary');
  return tags.length > 0 ? `${address} (${tags.join(', ')})` : address;
};

/**
 * Format a phone object for display: "+41 79 123 45 67 (mobile, primary)"
 * Exported for reuse by MergeReviewPanel's per-value star-pick chips.
 */
export const formatPhone = (phone: Record<string, unknown>): string => {
  const number = String(phone.number || phone.value || '');
  const tags: string[] = [];
  if (phone.type) tags.push(String(phone.type));
  if (phone.is_primary) tags.push('primary');
  return tags.length > 0 ? `${number} (${tags.join(', ')})` : number;
};

/**
 * Format an array value for human-readable display
 */
const formatArrayValue = (arr: unknown[]): string => {
  // Array of objects (emails, phones, etc.)
  if (arr.length > 0 && typeof arr[0] === 'object' && arr[0] !== null) {
    const first = arr[0] as Record<string, unknown>;

    // Detect emails (has address field)
    if ('address' in first) {
      return arr
        .map((item) => formatEmail(item as Record<string, unknown>))
        .join(', ');
    }

    // Detect phones (has number field)
    if ('number' in first) {
      return arr
        .map((item) => formatPhone(item as Record<string, unknown>))
        .join(', ');
    }

    // Generic objects with a value field
    if ('value' in first) {
      return arr
        .map((item) => String((item as Record<string, unknown>).value))
        .join(', ');
    }

    // Fallback for unknown object arrays
    return arr.map((item) => JSON.stringify(item)).join(', ');
  }

  // Array of primitives (tags, meeting IDs, etc.)
  return arr.map((item) => String(item)).join(', ');
};

/**
 * Renders a field value with appropriate styling based on selection and difference state
 */
export const FieldValue: React.FC<FieldValueProps> = ({
  value,
  isDifferent,
  isSelected = false,
}) => {
  if (isEmpty(value) || isEmptyArray(value)) {
    return <span className={getEmptyValueClass(isSelected)}>(empty)</span>;
  }

  // Format arrays into readable strings
  if (Array.isArray(value)) {
    return (
      <span className={getStringValueClass(isDifferent, isSelected)}>
        {formatArrayValue(value)}
      </span>
    );
  }

  // Plain objects (non-array) — unlikely but handle gracefully
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    // Email object
    if ('address' in obj) {
      return (
        <span className={getStringValueClass(isDifferent, isSelected)}>
          {formatEmail(obj)}
        </span>
      );
    }
    // Phone object
    if ('number' in obj) {
      return (
        <span className={getStringValueClass(isDifferent, isSelected)}>
          {formatPhone(obj)}
        </span>
      );
    }
    return (
      <span
        className={`text-sm ${isSelected ? 'text-primary font-semibold' : ''}`}
      >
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
