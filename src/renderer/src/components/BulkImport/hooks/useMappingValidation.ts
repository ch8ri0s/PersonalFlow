// SPDX-License-Identifier: EUPL-1.2
/**
 * useMappingValidation Hook
 * Validates column mappings and returns warnings
 */

interface ColumnMapping {
  csvColumnName: string;
  mappedToField: string | null;
}

interface ValidationResult {
  valid: boolean;
  warnings: string[];
}

export const useMappingValidation = (
  mappings: ColumnMapping[]
): ValidationResult => {
  const warnings: string[] = [];

  // Check if at least one required field is mapped
  const hasFirstName = mappings.some(
    (m) => m.mappedToField === 'firstName' && m.csvColumnName
  );

  if (!hasFirstName) {
    warnings.push('First Name is required but not mapped');
  }

  // Check for duplicate mappings (same field mapped twice)
  const fieldCounts = new Map<string, number>();
  mappings.forEach((m) => {
    if (m.mappedToField) {
      fieldCounts.set(
        m.mappedToField,
        (fieldCounts.get(m.mappedToField) || 0) + 1
      );
    }
  });

  fieldCounts.forEach((count, field) => {
    if (count > 1) {
      warnings.push(`${field} is mapped to multiple CSV columns`);
    }
  });

  return { valid: warnings.length === 0, warnings };
};
