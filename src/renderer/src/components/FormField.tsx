import React from 'react';
import { FormItem, FormLabel, FormMessage } from './ui/form';
import { cn } from "../utils/cn";

interface FormFieldProps {
  label: string;
  htmlFor?: string;
  error?: string;
  description?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const FormField: React.FC<FormFieldProps> = ({
  label,
  htmlFor,
  error,
  description,
  required = false,
  className,
  children,
}) => {
  return (
    <FormItem className={cn("space-y-1.5", className)}>
      <FormLabel 
        htmlFor={htmlFor} 
        className={cn(
          error ? "text-error-700" : "text-gray-700"
        )}
      >
        {label}
        {required && <span className="text-error-500 ml-0.5">*</span>}
      </FormLabel>
      
      {description && (
        <p className="text-xs text-gray-500 -mt-0.5">{description}</p>
      )}
      
      {children}
      
      {error && (
        <FormMessage>{error}</FormMessage>
      )}
    </FormItem>
  );
};
