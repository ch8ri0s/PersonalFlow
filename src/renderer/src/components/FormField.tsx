// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { FormItem, FormLabel, FormMessage } from '../ui';
import { cn } from '../utils/cn';

interface FormFieldProps {
  label: string;
  htmlFor?: string;
  error?: string;
  description?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
  'data-testid'?: string;
}

export const FormField: React.FC<FormFieldProps> = ({
  label,
  htmlFor,
  error,
  description,
  required = false,
  className,
  children,
  'data-testid': dataTestId,
}) => {
  return (
    <FormItem
      className={cn('space-y-1.5', className)}
      data-testid={dataTestId || 'form-field'}
    >
      <FormLabel
        htmlFor={htmlFor}
        className={cn(error ? 'text-error-700' : 'text-gray-700')}
        data-testid={dataTestId ? `${dataTestId}-label` : 'form-field-label'}
      >
        {label}
        {required && <span className="text-error-500 ml-0.5">*</span>}
      </FormLabel>

      {description && (
        <p
          className="text-xs text-gray-500 -mt-0.5"
          data-testid={
            dataTestId ? `${dataTestId}-description` : 'form-field-description'
          }
        >
          {description}
        </p>
      )}

      {children}

      {error && (
        <FormMessage
          data-testid={dataTestId ? `${dataTestId}-error` : 'form-field-error'}
        >
          {error}
        </FormMessage>
      )}
    </FormItem>
  );
};
