// SPDX-License-Identifier: EUPL-1.2
/**
 * Bulk Import validation helpers.
 *
 * Extracted from BulkImportService during the god-file split. Holds the
 * per-item validation used during the batch loop (`validateItem`, which
 * throws ValidationError to abort a single row) and the standalone
 * `validateImportData` data-quality pass (which collects errors/warnings
 * without throwing). Behavior is preserved verbatim from the monolith.
 */

import { ValidationError } from '../../../../utils/errors';
import type { BulkImportItem } from '../helpers/types';

function hasContactIdentity(data: Record<string, unknown>): boolean {
  return Boolean(
    data.first_name ||
      data.last_name ||
      data.email ||
      data.firstName ||
      data.lastName
  );
}

export interface ImportDataValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Validate a single item before creating its entity. Throws
 * ValidationError (caught per-row by the engine) when the item is
 * structurally invalid. Mirrors the inline checks the monolith ran
 * inside the batch transaction loop.
 */
export function validateItem(item: BulkImportItem, globalIndex: number): void {
  if (!item.entity_type || (item.entity_type as string).trim() === '') {
    throw new ValidationError('Entity type is required', {
      index: globalIndex,
      operation: 'bulkImport',
    });
  }

  if (!item.data || typeof item.data !== 'object') {
    throw new ValidationError('Entity data must be an object', {
      index: globalIndex,
      operation: 'bulkImport',
    });
  }

  if (item.entity_type === 'Contact') {
    if (!hasContactIdentity(item.data)) {
      throw new ValidationError(
        'Contact must have at least first_name, last_name, or email',
        {
          index: globalIndex,
          operation: 'bulkImport',
        }
      );
    }
  } else if (item.entity_type === 'Company') {
    if (!item.data.name) {
      throw new ValidationError('Company must have a name', {
        index: globalIndex,
        operation: 'bulkImport',
      });
    }
  } else if (item.entity_type === 'Tag') {
    if (!item.data.name) {
      throw new ValidationError('Tag must have a name', {
        index: globalIndex,
        operation: 'bulkImport',
      });
    }
  }
}

/**
 * Validate one item for the data-quality pass, pushing into the shared
 * errors/warnings arrays. Extracted from `validateImportData` so that
 * function stays within the cognitive-complexity budget.
 */
function validateImportDataItem(
  item: BulkImportItem,
  index: number,
  errors: string[],
  warnings: string[]
): void {
  if (!item.entity_type) {
    errors.push(`Item ${index}: entity_type is required`);
    return;
  }

  if (!item.data || typeof item.data !== 'object') {
    errors.push(`Item ${index}: data must be an object`);
    return;
  }

  switch (item.entity_type) {
    case 'Contact':
      if (!hasContactIdentity(item.data)) {
        warnings.push(
          `Item ${index}: Contact should have at least first_name, last_name, or email`
        );
      }
      break;
    case 'Company':
      if (!item.data.name) {
        errors.push(`Item ${index}: Company must have a name`);
      }
      break;
    case 'Email':
      if (!item.data.address) {
        errors.push(`Item ${index}: Email must have an address`);
      }
      break;
  }
}

/**
 * Validate an entire import payload, collecting errors and warnings.
 * Pure function — does not throw. Mirrors the monolith's
 * `validateImportData` body exactly.
 */
export function validateImportData(
  data: BulkImportItem[]
): ImportDataValidation {
  const errors: string[] = [];
  const warnings: string[] = [];

  for (const [index, item] of data.entries()) {
    validateImportDataItem(item, index, errors, warnings);
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}
