// SPDX-License-Identifier: EUPL-1.2

/** Format an array value for display, matching FieldValue patterns */
export const formatArrayDisplay = (value: any): string => {
  if (!value || (Array.isArray(value) && value.length === 0)) {
    return '';
  }
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === 'object') {
          const displayValue = item.value || item.email || item.phone || '';
          const isPrimary = item.isPrimary;
          return isPrimary ? `${displayValue} (primary)` : displayValue;
        }
        return String(item);
      })
      .filter(Boolean)
      .join(', ');
  }
  return String(value || '');
};

export const areFieldsIdentical = (
  primaryValue: any,
  secondaryValue: any,
  type: string
): boolean => {
  if (type === 'array') {
    return (
      formatArrayDisplay(primaryValue) === formatArrayDisplay(secondaryValue)
    );
  }
  return primaryValue === secondaryValue;
};

export const formatDisplayName = (
  firstName: string,
  lastName: string
): string => {
  return `${firstName} ${lastName}`.trim();
};

export const isValueEmpty = (value: any): boolean => {
  if (value === null || value === undefined || value === '') return true;
  if (typeof value === 'string' && value.trim() === '') return true;
  if (Array.isArray(value) && value.length === 0) return true;
  return false;
};

export const getValueCellClass = (
  isSelected: boolean,
  side: 'left' | 'right'
): string => {
  if (isSelected) {
    return side === 'left'
      ? 'bg-info-50 dark:bg-info-700/20 ring-2 ring-inset ring-info-600 dark:ring-info-400'
      : 'bg-warning-50 dark:bg-warning-800/30 ring-2 ring-inset ring-warning-600 dark:ring-warning-400';
  }
  return 'hover:bg-muted';
};
