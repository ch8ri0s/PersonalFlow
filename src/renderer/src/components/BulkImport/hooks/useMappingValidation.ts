// SPDX-License-Identifier: EUPL-1.2
/**
 * useMappingValidation Hook
 * Validates column mappings and returns warnings
 */

interface ColumnMapping {
  csv_column_name: string;
  mapped_to_field: string | null;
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
    (m) => m.mapped_to_field === 'firstName' && m.csv_column_name
  );

  if (!hasFirstName) {
    warnings.push('First Name is required but not mapped');
  }

  // Check for duplicate mappings (same field mapped twice)
  const fieldCounts = new Map<string, number>();
  mappings.forEach((m) => {
    if (m.mapped_to_field) {
      fieldCounts.set(
        m.mapped_to_field,
        (fieldCounts.get(m.mapped_to_field) || 0) + 1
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
