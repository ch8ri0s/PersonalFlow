import React from 'react';
import { Plus, X } from 'lucide-react';
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui';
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
          className={validationErrors.firstName ? 'border-red-500' : ''}
          placeholder="John"
        />
        {validationErrors.firstName && (
          <p className="text-red-500 text-xs mt-1">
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
          className={validationErrors.lastName ? 'border-red-500' : ''}
          placeholder="Doe"
        />
        {validationErrors.lastName && (
          <p className="text-red-500 text-xs mt-1">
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
          placeholder="Software Engineer"
        />
      </div>

      <div>
        <Label htmlFor="companyName">Company</Label>
        <Input
          id="companyName"
          value={formData.companyName}
          onChange={(e) => updateFormField('companyName', e.target.value)}
          placeholder="Acme Corp"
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
      <Button type="button" variant="outline" size="sm"
onClick={addEmail}>
        <Plus className="h-4 w-4 mr-1" />
        Add Email
      </Button>
    </div>

    {formData.emails?.map((email: any, index: number) => (
      <div key={email.key || `email-${index}`} className="flex gap-2 mb-2">
        <Input
          value={email.value}
          onChange={(e) => updateEmail(index, 'value', e.target.value)}
          placeholder="john@example.com"
          className={validationErrors[`email-${index}`] ? 'border-red-500' : ''}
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
              <p key={`email-error-${index}`} className="text-red-500 text-xs">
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
          <Button type="button" variant="outline" size="sm"
onClick={addPhone}>
            <Plus className="h-4 w-4 mr-1" />
            Add Phone
          </Button>
        </div>

        {formData.phones?.map((phone: any, index: number) => (
          <div key={phone.key || `phone-${index}`} className="flex gap-2 mb-2">
            <Input
              value={phone.value}
              onChange={(e) => updatePhone(index, 'value', e.target.value)}
              placeholder="+1 (555) 123-4567"
              className={
                validationErrors[`phone-${index}`] ? 'border-red-500' : ''
              }
            />
            <Select
              value={phone.type}
              onValueChange={(value) => updatePhone(index, 'type', value)}
            >
              <SelectTrigger className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="work">Work</SelectItem>
                <SelectItem value="mobile">Mobile</SelectItem>
                <SelectItem value="home">Home</SelectItem>
              </SelectContent>
            </Select>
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
