// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CheckCircle, XCircle } from 'lucide-react';

const getValidationStatusIcon = (validation: any) => {
  if (validation.isValid) {
    return <CheckCircle className="h-4 w-4 text-green-500" />;
  }
  return <XCircle className="h-4 w-4 text-red-500" />;
};

export const ValidationTab: React.FC<{
  validation: any;
  isSubmitting: boolean;
}> = ({ validation, isSubmitting }) => (
  <div className="space-y-3">
    <div className="flex items-center space-x-2">
      {getValidationStatusIcon(validation)}
      <span className="text-sm font-medium">
        {validation.isValid
          ? 'All validations passed'
          : 'Validation errors found'}
      </span>
    </div>

    {Object.keys(validation.errors).length > 0 && (
      <div>
        <h4 className="text-sm font-medium text-red-400 mb-2">
          Validation Errors
        </h4>
        <div className="space-y-1 text-xs">
          {Object.entries(validation.errors).map(([field, error]) => (
            <div key={field} className="text-red-300">
              <span className="text-gray-400">{field}:</span> {String(error)}
            </div>
          ))}
        </div>
      </div>
    )}

    <div>
      <h4 className="text-sm font-medium text-action-400 mb-2">
        Validation Summary
      </h4>
      <div className="text-xs space-y-1">
        <div>
          <span className="text-gray-400">Valid:</span>{' '}
          {validation.isValid ? 'Yes' : 'No'}
        </div>
        <div>
          <span className="text-gray-400">Error Count:</span>{' '}
          {Object.keys(validation.errors).length}
        </div>
        <div>
          <span className="text-gray-400">Can Submit:</span>{' '}
          {validation.isValid && !isSubmitting ? 'Yes' : 'No'}
        </div>
      </div>
    </div>
  </div>
);
