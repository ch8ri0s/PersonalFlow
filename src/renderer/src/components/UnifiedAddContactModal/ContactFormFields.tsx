import React, { useRef, useEffect } from 'react';
import type {
  UnifiedContactFormData,
  ValidationError,
} from '../../types/UnifiedContactModal';
import { CompanyAutocomplete } from '../CompanyAutocomplete';

interface ContactFormFieldsProps {
  formData: UnifiedContactFormData;
  onChange: (data: Partial<UnifiedContactFormData>) => void;
  errors: ValidationError[];
  autoFocus?: boolean;
}

export const ContactFormFields: React.FC<ContactFormFieldsProps> = ({
  formData,
  onChange,
  errors,
  autoFocus = false,
}) => {
  const firstInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (autoFocus && firstInputRef.current) {
      firstInputRef.current.focus();
    }
  }, [autoFocus]);

  const handleFieldChange = (
    field: keyof UnifiedContactFormData,
    value: string
  ) => {
    onChange({ [field]: value });
  };

  const getFieldError = (field: string) => {
    return errors.find((error) => error.field === field)?.message;
  };

  return (
    <div className="space-y-4">
      {/* Name Fields */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">
            First Name *
          </label>
          <input
            ref={firstInputRef}
            type="text"
            value={formData.firstName}
            onChange={(e) => handleFieldChange('firstName', e.target.value)}
            className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-[var(--color-brand-500)] focus:border-transparent ${
              getFieldError('firstName')
                ? 'border-[var(--color-red-500)]'
                : 'border-[var(--color-gray-300)]'
            }`}
            placeholder="Enter first name"
          />
          {getFieldError('firstName') && (
            <p className="mt-1 text-sm text-[var(--color-red-600)]">
              {getFieldError('firstName')}
            </p>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">
            Last Name *
          </label>
          <input
            type="text"
            value={formData.lastName}
            onChange={(e) => handleFieldChange('lastName', e.target.value)}
            className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-[var(--color-brand-500)] focus:border-transparent ${
              getFieldError('lastName')
                ? 'border-[var(--color-red-500)]'
                : 'border-[var(--color-gray-300)]'
            }`}
            placeholder="Enter last name"
          />
          {getFieldError('lastName') && (
            <p className="mt-1 text-sm text-[var(--color-red-600)]">
              {getFieldError('lastName')}
            </p>
          )}
        </div>
      </div>

      {/* Email Field (primary) */}
      <div>
        <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">
          Email
        </label>
        <input
          type="email"
          value={formData.emails?.[0]?.value || ''}
          onChange={(e) => {
            const primary = formData.emails?.[0];
            const updated = primary
              ? [{ ...primary, value: e.target.value }]
              : [
                  {
                    id: 'email-0',
                    value: e.target.value,
                    isPrimary: true,
                  } as any,
                ];
            onChange({ emails: updated });
          }}
          className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-[var(--color-brand-500)] focus:border-transparent ${
            getFieldError('emails')
              ? 'border-[var(--color-red-500)]'
              : 'border-[var(--color-gray-300)]'
          }`}
          placeholder="Enter email address"
        />
        {getFieldError('emails') && (
          <p className="mt-1 text-sm text-[var(--color-red-600)]">
            {getFieldError('emails')}
          </p>
        )}
      </div>

      {/* Phone Field (primary) */}
      <div>
        <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">
          Phone
        </label>
        <input
          type="tel"
          value={formData.phones?.[0]?.value || ''}
          onChange={(e) => {
            const primary = formData.phones?.[0];
            const updated = primary
              ? [{ ...primary, value: e.target.value }]
              : [
                  {
                    id: 'phone-0',
                    value: e.target.value,
                    isPrimary: true,
                  } as any,
                ];
            onChange({ phones: updated });
          }}
          className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-[var(--color-brand-500)] focus:border-transparent ${
            getFieldError('phones')
              ? 'border-[var(--color-red-500)]'
              : 'border-[var(--color-gray-300)]'
          }`}
          placeholder="Enter phone number"
        />
        {getFieldError('phones') && (
          <p className="mt-1 text-sm text-[var(--color-red-600)]">
            {getFieldError('phones')}
          </p>
        )}
      </div>

      {/* Company Field */}
      <div>
        <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">
          Company
        </label>
        <CompanyAutocomplete
          value={formData.company}
          onChange={(value) => handleFieldChange('company', value)}
          placeholder="Enter company name"
          className={`w-full ${
            getFieldError('company')
              ? 'border-[var(--color-red-500)]'
              : 'border-[var(--color-gray-300)]'
          }`}
        />
        {getFieldError('company') && (
          <p className="mt-1 text-sm text-[var(--color-red-600)]">
            {getFieldError('company')}
          </p>
        )}
      </div>

      {/* Job Title Field */}
      <div>
        <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">
          Job Title
        </label>
        <input
          type="text"
          value={formData.jobTitle}
          onChange={(e) => handleFieldChange('jobTitle', e.target.value)}
          className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-[var(--color-brand-500)] focus:border-transparent ${
            getFieldError('jobTitle')
              ? 'border-[var(--color-red-500)]'
              : 'border-[var(--color-gray-300)]'
          }`}
          placeholder="Enter job title"
        />
        {getFieldError('jobTitle') && (
          <p className="mt-1 text-sm text-[var(--color-red-600)]">
            {getFieldError('jobTitle')}
          </p>
        )}
      </div>

      {/* Location Field (removed from form data type; keep extra via notes or not shown) */}
      <div>
        <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">
          Location
        </label>
        <input
          type="text"
          value={(formData as any).location || ''}
          onChange={(e) => onChange({} as any)}
          className="w-full px-3 py-2 border border-[var(--color-gray-300)] rounded-md focus:ring-2 focus:ring-[var(--color-brand-500)] focus:border-transparent"
          placeholder="Enter location"
        />
      </div>

      {/* LinkedIn URL Field */}
      <div>
        <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">
          LinkedIn Profile
        </label>
        <input
          type="url"
          value={formData.linkedinUrl}
          onChange={(e) => handleFieldChange('linkedinUrl', e.target.value)}
          className={`w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-[var(--color-brand-500)] focus:border-transparent ${
            getFieldError('linkedinUrl')
              ? 'border-[var(--color-red-500)]'
              : 'border-[var(--color-gray-300)]'
          }`}
          placeholder="https://linkedin.com/in/..."
        />
        {getFieldError('linkedinUrl') && (
          <p className="mt-1 text-sm text-[var(--color-red-600)]">
            {getFieldError('linkedinUrl')}
          </p>
        )}
      </div>

      {/* Notes Field */}
      <div>
        <label className="block text-sm font-medium text-[var(--color-gray-700)] mb-1">
          Notes
        </label>
        <textarea
          value={formData.notes}
          onChange={(e) => handleFieldChange('notes', e.target.value)}
          rows={3}
          className="w-full px-3 py-2 border border-[var(--color-gray-300)] rounded-md focus:ring-2 focus:ring-[var(--color-brand-500)] focus:border-transparent resize-none"
          placeholder="Add any additional notes about this contact..."
        />
      </div>
    </div>
  );
};
