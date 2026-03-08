// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Plus, X } from 'lucide-react';
import { Button, Input, Label } from '../../ui';
import { CompanyAutocomplete } from '../CompanyAutocomplete';
import type { UseStreamlinedContactFormReturn } from '../../hooks/domain/useStreamlinedContactForm';
import type { StreamlinedContactData } from '../../types/streamlinedContact';

interface StreamlinedContactFormProps {
  formHook: UseStreamlinedContactFormReturn;
}

// Helper components to reduce complexity
const BasicInfoSection: React.FC<{
  formData: any;
  validationErrors: any;
  updateFormField: (field: keyof StreamlinedContactData, value: any) => void;
}> = ({ formData, validationErrors, updateFormField }) => (
  <>
    <div className="grid grid-cols-2 gap-4">
      <div>
        <Label htmlFor="firstName">First Name *</Label>
        <Input
          id="firstName"
          value={formData.firstName}
          onChange={(e) => updateFormField('firstName', e.target.value)}
          className={`bg-input-background ${validationErrors.firstName ? 'border-destructive' : ''}`}
          placeholder="John"
        />
        {validationErrors.firstName && (
          <p className="text-destructive text-xs mt-1">
            {validationErrors.firstName}
          </p>
        )}
      </div>

      <div>
        <Label htmlFor="lastName">Last Name *</Label>
        <Input
          id="lastName"
          value={formData.lastName}
          onChange={(e) => updateFormField('lastName', e.target.value)}
          className={`bg-input-background ${validationErrors.lastName ? 'border-destructive' : ''}`}
          placeholder="Doe"
        />
        {validationErrors.lastName && (
          <p className="text-destructive text-xs mt-1">
            {validationErrors.lastName}
          </p>
        )}
      </div>
    </div>

    <div className="grid grid-cols-2 gap-4">
      <div>
        <Label htmlFor="jobTitle">Job Title</Label>
        <Input
          id="jobTitle"
          value={formData.jobTitle}
          onChange={(e) => updateFormField('jobTitle', e.target.value)}
          className="bg-input-background"
          placeholder="Software Engineer"
        />
      </div>

      <div>
        <Label htmlFor="companyName">Company</Label>
        <CompanyAutocomplete
          value={formData.companyName || ''}
          onChange={(value) => updateFormField('companyName', value)}
          emails={formData.emails?.map((e: any) => e.value).filter(Boolean)}
          placeholder="Search or enter company name"
        />
      </div>
    </div>
  </>
);

const EmailSection: React.FC<{
  formData: any;
  validationErrors: any;
  addEmail: () => void;
  removeEmail: (index: number) => void;
  updateEmail: (
    index: number,
    field: 'value' | 'isPrimary',
    value: string | boolean
  ) => void;
}> = ({ formData, validationErrors, addEmail, removeEmail, updateEmail }) => (
  <div>
    <div className="flex items-center justify-between mb-2">
      <Label>Email Addresses</Label>
      <Button type="button" variant="outline" size="sm" onClick={addEmail}>
        <Plus className="h-4 w-4 mr-1" />
        Add Email
      </Button>
    </div>

    {formData.emails?.map((email: any, index: number) => (
      <div key={email.key} className="flex gap-2 mb-2">
        <Input
          value={email.value}
          onChange={(e) => updateEmail(index, 'value', e.target.value)}
          placeholder="john@example.com"
          className={`bg-input-background ${validationErrors[`email-${index}`] ? 'border-destructive' : ''}`}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => removeEmail(index)}
          disabled={formData.emails?.length === 1}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
    ))}

    {formData.emails?.some(
      (_: any, index: number) => validationErrors[`email-${index}`]
    ) && (
      <div className="space-y-1">
        {formData.emails.map(
          (_: any, index: number) =>
            validationErrors[`email-${index}`] && (
              <p
                key={`email-error-${index}`}
                className="text-destructive text-xs"
              >
                Email {index + 1}: {validationErrors[`email-${index}`]}
              </p>
            )
        )}
      </div>
    )}
  </div>
);

export const StreamlinedContactForm: React.FC<StreamlinedContactFormProps> = ({
  formHook,
}) => {
  const {
    formData,
    validationErrors,
    updateFormField,
    addEmail,
    removeEmail,
    updateEmail,
    addPhone,
    removePhone,
    updatePhone,
  } = formHook;

  return (
    <div className="space-y-6">
      <BasicInfoSection
        formData={formData}
        validationErrors={validationErrors}
        updateFormField={updateFormField}
      />

      <EmailSection
        formData={formData}
        validationErrors={validationErrors}
        addEmail={addEmail}
        removeEmail={removeEmail}
        updateEmail={updateEmail}
      />

      <div>
        <div className="flex items-center justify-between mb-2">
          <Label>Phone Numbers</Label>
          <Button type="button" variant="outline" size="sm" onClick={addPhone}>
            <Plus className="h-4 w-4 mr-1" />
            Add Phone
          </Button>
        </div>

        {formData.phones?.map((phone: any, index: number) => (
          <div key={phone.key} className="flex gap-2 mb-2">
            <Input
              value={phone.value}
              onChange={(e) => updatePhone(index, 'value', e.target.value)}
              placeholder="+41 79 123 45 67"
              className={`bg-input-background ${validationErrors[`phone-${index}`] ? 'border-destructive' : ''}`}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => removePhone(index)}
              disabled={formData.phones?.length === 1}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
};

export default StreamlinedContactForm;
