// SPDX-License-Identifier: EUPL-1.2
/**
 * Change Detection Utilities for Contact Forms
 *
 * Provides utilities for tracking changes between original and current
 * form data in edit mode. Extracted from contactValidation.ts for
 * file size compliance.
 */

export interface FieldChange {
  field: string;
  originalValue: any;
  newValue: any;
  changeType: 'modified' | 'added' | 'removed';
}

export interface FieldChanges {
  changes: FieldChange[];
  modifiedCount: number;
  addedCount: number;
  removedCount: number;
}

/**
 * Determine change type based on original and current values
 */
function determineChangeType(
  originalValue: any,
  currentValue: any
): 'modified' | 'added' | 'removed' {
  const isOriginalEmpty =
    originalValue === undefined ||
    originalValue === null ||
    originalValue === '';
  const isCurrentEmpty =
    currentValue === undefined || currentValue === null || currentValue === '';

  if (isOriginalEmpty) return 'added';
  if (isCurrentEmpty) return 'removed';
  return 'modified';
}

/**
 * Detect array field changes
 */
function detectArrayChanges(
  key: string,
  originalValue: any,
  currentValue: any
): FieldChange | null {
  const originalArray = originalValue || [];
  const currentArray = currentValue || [];

  if (JSON.stringify(originalArray) !== JSON.stringify(currentArray)) {
    return {
      field: key,
      originalValue: originalArray,
      newValue: currentArray,
      changeType: 'modified',
    };
  }

  return null;
}

/**
 * Detect primitive field changes
 */
function detectPrimitiveChanges(
  key: string,
  originalValue: any,
  currentValue: any
): FieldChange | null {
  if (originalValue === currentValue) {
    return null;
  }

  return {
    field: key,
    originalValue,
    newValue: currentValue,
    changeType: determineChangeType(originalValue, currentValue),
  };
}

/**
 * Detect all changes between original and current form data
 */
export function detectChanges(
  original: Record<string, any>,
  current: Record<string, any>
): FieldChanges {
  const changes: FieldChange[] = [];
  const allKeys = new Set([...Object.keys(original), ...Object.keys(current)]);

  allKeys.forEach((key) => {
    const originalValue = original[key];
    const currentValue = current[key];

    let change: FieldChange | null = null;

    if (Array.isArray(originalValue) || Array.isArray(currentValue)) {
      change = detectArrayChanges(key, originalValue, currentValue);
    } else {
      change = detectPrimitiveChanges(key, originalValue, currentValue);
    }

    if (change) {
      changes.push(change);
    }
  });

  return {
    changes,
    modifiedCount: changes.filter((c) => c.changeType === 'modified').length,
    addedCount: changes.filter((c) => c.changeType === 'added').length,
    removedCount: changes.filter((c) => c.changeType === 'removed').length,
  };
}
