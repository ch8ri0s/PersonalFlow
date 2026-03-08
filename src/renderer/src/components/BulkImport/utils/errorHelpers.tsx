// SPDX-License-Identifier: EUPL-1.2
import { AlertCircle, XCircle, AlertTriangle } from 'lucide-react';

export interface ValidationError {
  row_number: number;
  field_name: string;
  error_type: string;
  error_message: string;
}

export const getErrorTypeLabel = (type: string): string => {
  const labels: Record<string, string> = {
    missing_required: 'Missing Required Field',
    invalid_email: 'Invalid Email',
    invalid_phone: 'Invalid Phone',
    invalid_format: 'Invalid Format',
    duplicate: 'Duplicate Entry',
  };
  return labels[type] || type;
};

export const getErrorTypeIcon = (type: string) => {
  switch (type) {
    case 'missing_required':
      return <AlertCircle className="w-4 h-4 text-error-500" />;
    case 'invalid_email':
    case 'invalid_phone':
    case 'invalid_format':
      return <XCircle className="w-4 h-4 text-orange-500" />;
    case 'duplicate':
      return <AlertTriangle className="w-4 h-4 text-warning-600" />;
    default:
      return <AlertCircle className="w-4 h-4 text-gray-500" />;
  }
};

export const groupErrorsByType = (
  errors: ValidationError[]
): Record<string, ValidationError[]> => {
  return errors.reduce(
    (acc, error) => {
      if (!acc[error.error_type]) {
        acc[error.error_type] = [];
      }
      acc[error.error_type].push(error);
      return acc;
    },
    {} as Record<string, ValidationError[]>
  );
};
