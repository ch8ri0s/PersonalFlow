// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { ContactSuggestion } from '../../../../../types/shared/ContactSuggestion';
import type { ContactFormData } from '../utils/bulkAddHelpers';
import { useTranslation } from '../../../hooks';

interface BulkContactFormProps {
  suggestion: ContactSuggestion;
  contactData: ContactFormData;
  onInputChange: (field: keyof ContactFormData, value: string) => void;
}

interface FormFieldProps {
  label: string;
  type: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  required?: boolean;
  testId: string;
  rows?: number;
}

const FormField: React.FC<FormFieldProps> = ({
  label,
  type,
  value,
  onChange,
  placeholder,
  required,
  testId,
  rows,
}) => (
  <div className="form-group">
    <label>
      {label} {required && '*'}
    </label>
    {type === 'textarea' ? (
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        rows={rows}
        data-testid={testId}
      />
    ) : (
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        required={required}
        data-testid={testId}
      />
    )}
  </div>
);

export const BulkContactForm: React.FC<BulkContactFormProps> = ({
  suggestion,
  contactData,
  onInputChange,
}) => {
  const { tContacts, tForms } = useTranslation();
  const id = suggestion.id;

  return (
    <div className="contact-form">
      <div className="form-row">
        <FormField
          label={tContacts('firstName')}
          type="text"
          value={contactData.firstName || ''}
          onChange={(v) => onInputChange('firstName', v)}
          placeholder={tForms('firstNamePlaceholder')}
          required
          testId={`modal-bulk-add-contact-${id}-firstname-input`}
        />
        <FormField
          label={tContacts('lastName')}
          type="text"
          value={contactData.lastName || ''}
          onChange={(v) => onInputChange('lastName', v)}
          placeholder={tForms('lastNamePlaceholder')}
          testId={`modal-bulk-add-contact-${id}-lastname-input`}
        />
      </div>

      <div className="form-row">
        <FormField
          label={tContacts('email')}
          type="email"
          value={contactData.email || ''}
          onChange={(v) => onInputChange('email', v)}
          placeholder={tForms('emailPlaceholder')}
          required
          testId={`modal-bulk-add-contact-${id}-email-input`}
        />
        <FormField
          label={tContacts('company')}
          type="text"
          value={contactData.company || ''}
          onChange={(v) => onInputChange('company', v)}
          placeholder={tForms('companyPlaceholder')}
          testId={`modal-bulk-add-contact-${id}-company-input`}
        />
      </div>

      <div className="form-row">
        <FormField
          label={tContacts('jobTitle')}
          type="text"
          value={contactData.jobTitle || ''}
          onChange={(v) => onInputChange('jobTitle', v)}
          placeholder={tForms('jobTitlePlaceholder')}
          testId={`modal-bulk-add-contact-${id}-jobtitle-input`}
        />
        <FormField
          label={tContacts('phone')}
          type="tel"
          value={contactData.phone || ''}
          onChange={(v) => onInputChange('phone', v)}
          placeholder={tForms('phonePlaceholder')}
          testId={`modal-bulk-add-contact-${id}-phone-input`}
        />
      </div>

      <FormField
        label={tContacts('notes')}
        type="textarea"
        value={contactData.notes || ''}
        onChange={(v) => onInputChange('notes', v)}
        placeholder={tForms('additionalNotesPlaceholder')}
        testId={`modal-bulk-add-contact-${id}-notes-textarea`}
        rows={2}
      />
    </div>
  );
};
