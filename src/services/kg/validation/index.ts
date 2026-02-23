// SPDX-License-Identifier: EUPL-1.2
export { EntityValidationService } from './EntityValidationService';
export { RelationshipValidator } from './RelationshipValidator';
export type {
  ValidationRule,
  ValidationContext,
  ValidationResult,
  CardinalityRule,
  TypeCompatibilityRule,
} from './RelationshipValidator';

// Validation types and helpers
export * from './ValidationTypes';
export * from './ValidationHelpers';
export * from './EntityValidators';
