/**
 * ValidationErrors - Validation error display component
 *
 * Extracted from WizardVariant.tsx to reduce component complexity
 * and comply with ESLint rules.
 */

import React from 'react';

// =============================================================================
// Types
// =============================================================================

export interface ValidationErrorsProps {
  errors: Record<string, string>;
}

// =============================================================================
// Component
// =============================================================================

export const ValidationErrors: React.FC<ValidationErrorsProps> = ({ errors }) => {
  if (Object.keys(errors).length === 0) {
    return null;
  }

  return (
    <div
      className="px-4 py-2 bg-red-50 border-t border-red-200"
      data-testid="validation-errors-container"
    >
      {errors.firstName && (
        <p id="firstName-error" role="alert" className="text-sm text-red-600">
          {errors.firstName}
        </p>
      )}
      {errors.lastName && (
        <p id="lastName-error" role="alert" className="text-sm text-red-600">
          {errors.lastName}
        </p>
      )}
      {errors.emails && (
        <p id="emails-error" role="alert" className="text-sm text-red-600">
          {errors.emails}
        </p>
      )}
      {errors.phones && (
        <p id="phones-error" role="alert" className="text-sm text-red-600">
          {errors.phones}
        </p>
      )}
    </div>
  );
};

export default ValidationErrors;
