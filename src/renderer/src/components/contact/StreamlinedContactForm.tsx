// SPDX-License-Identifier: EUPL-1.2
import React, { useMemo } from 'react';
import { Plus, X } from 'lucide-react';
import { Button, Input, Label } from '../../ui';
import { CompanyAutocomplete } from '../CompanyAutocomplete';
import { useTranslation } from '../../hooks';
import type { UseStreamlinedContactFormReturn } from '../../hooks/domain/useStreamlinedContactForm';
import type { StreamlinedContactData } from '../../types/streamlinedContact';
import {
  formatAsYouType,
  detectCountry,
  countryFlag,
  countryName,
} from '../../utils/phoneFormatter';

interface StreamlinedContactFormProps {
  formHook: UseStreamlinedContactFormReturn;
}

// Helper components to reduce complexity
const BasicInfoSection: React.FC<{
  formData: any;
  validationErrors: any;
  updateFormField: (field: keyof StreamlinedContactData, value: any) => void;
}> = ({ formData, validationErrors, updateFormField }) => {
  const { tContacts } = useTranslation();
  return (
    <>
      <div className="grid grid-cols-2 gap-4">
        <div>
          <Label htmlFor="firstName">{tContacts('form.firstName')} *</Label>
          <Input
            id="firstName"
            value={formData.firstName}
            onChange={(e) => updateFormField('firstName', e.target.value)}
            className={`bg-input-background ${validationErrors.firstName ? 'border-destructive' : ''}`}
            placeholder={tContacts('form.firstNamePlaceholder')}
          />
          {validationErrors.firstName && (
            <p className="text-destructive text-xs mt-1">
              {validationErrors.firstName}
            </p>
          )}
        </div>

        <div>
          <Label htmlFor="lastName">{tContacts('form.lastName')} *</Label>
          <Input
            id="lastName"
            value={formData.lastName}
            onChange={(e) => updateFormField('lastName', e.target.value)}
            className={`bg-input-background ${validationErrors.lastName ? 'border-destructive' : ''}`}
            placeholder={tContacts('form.lastNamePlaceholder')}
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
          <Label htmlFor="jobTitle">{tContacts('form.jobTitle')}</Label>
          <Input
            id="jobTitle"
            value={formData.jobTitle}
            onChange={(e) => updateFormField('jobTitle', e.target.value)}
            className="bg-input-background"
            placeholder={tContacts('form.jobTitlePlaceholder')}
          />
        </div>

        <div>
          <Label htmlFor="companyName">{tContacts('form.company')}</Label>
          <CompanyAutocomplete
            value={formData.companyName || ''}
            onChange={(value) => {
              updateFormField('companyName', value);
              // Clear companyId when user types freely (not selecting from dropdown)
              updateFormField('companyId', undefined);
            }}
            onCompanySelect={(option) => {
              updateFormField('companyName', option.name);
              updateFormField(
                'companyId',
                option.isNew ? undefined : option.id
              );
            }}
            emails={formData.emails?.map((e: any) => e.value).filter(Boolean)}
            placeholder={tContacts('form.companyPlaceholder')}
          />
        </div>
      </div>
    </>
  );
};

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
}> = ({ formData, validationErrors, addEmail, removeEmail, updateEmail }) => {
  const { tContacts } = useTranslation();
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <Label>{tContacts('form.emailAddresses')}</Label>
        <Button type="button" variant="outline" size="sm" onClick={addEmail}>
          <Plus className="h-4 w-4 mr-1" aria-hidden="true" />
          {tContacts('form.addEmail')}
        </Button>
      </div>

      {formData.emails?.map((email: any, index: number) => (
        <div key={email.key} className="flex gap-2 mb-2">
          <Input
            value={email.value}
            onChange={(e) => updateEmail(index, 'value', e.target.value)}
            placeholder={tContacts('form.emailPlaceholder')}
            data-focus-field="email"
            className={`bg-input-background ${validationErrors[`email-${index}`] ? 'border-destructive' : ''}`}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => removeEmail(index)}
            disabled={formData.emails?.length === 1}
            aria-label={tContacts('form.removeEmail')}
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
                  {tContacts('form.emailIndex', { index: index + 1 })}:{' '}
                  {validationErrors[`email-${index}`]}
                </p>
              )
          )}
        </div>
      )}
    </div>
  );
};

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

      <PhoneSection
        formData={formData}
        validationErrors={validationErrors}
        addPhone={addPhone}
        removePhone={removePhone}
        updatePhone={updatePhone}
      />
    </div>
  );
};

const PhoneRow: React.FC<{
  phone: any;
  index: number;
  validationError?: string;
  onChange: (value: string) => void;
  onRemove: () => void;
  removeDisabled: boolean;
}> = ({
  phone,
  index,
  validationError,
  onChange,
  onRemove,
  removeDisabled,
}) => {
  const { tContacts } = useTranslation();
  // The input is an uncontrolled-format text field: it shows exactly
  // what the user typed (so the caret stays put even when editing the
  // country-code digits). The formatted preview + flag shows up in the
  // helper line below, giving live feedback without fighting the caret.
  //
  // We only show the helper once the number parses to a valid country
  // AND the formatted version differs from the raw input — otherwise
  // the preview would just duplicate what the user is already seeing.
  const detected = useMemo(
    () => detectCountry(phone.value || ''),
    [phone.value]
  );
  const preview = useMemo(
    () => formatAsYouType(phone.value || '', detected ?? undefined),
    [phone.value, detected]
  );
  const flag = countryFlag(detected);
  const country = countryName(detected);
  const showPreview =
    !!phone.value && !!detected && preview && preview !== phone.value;

  return (
    <div className="mb-2">
      <div className="flex gap-2">
        <Input
          value={phone.value || ''}
          onChange={(e) => onChange(e.target.value)}
          placeholder={tContacts('form.phonePlaceholder')}
          data-focus-field="phone"
          className={`bg-input-background ${validationError ? 'border-destructive' : ''}`}
          aria-describedby={`phone-${index}-helper`}
          inputMode="tel"
          autoComplete="tel"
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRemove}
          disabled={removeDisabled}
          aria-label={tContacts('form.removePhone')}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
      {/* Helper text: flag, country name, and the formatted preview.
          Rendering this as a read-only line (not as the input value)
          avoids the classic as-you-type caret-jump where the formatter
          rewrites the string on every keystroke and the browser loses
          the caret position when the user edits mid-string (e.g. the
          country-code digits). */}
      {phone.value && flag && (
        <p
          id={`phone-${index}-helper`}
          className="text-xs text-muted-foreground mt-1 ml-1 flex items-center gap-1"
        >
          <span aria-hidden="true">{flag}</span>
          <span>{country}</span>
          {showPreview && (
            <>
              <span aria-hidden="true" className="mx-1">
                ·
              </span>
              <span className="font-mono">{preview}</span>
            </>
          )}
        </p>
      )}
    </div>
  );
};

const PhoneSection: React.FC<{
  formData: any;
  validationErrors: any;
  addPhone: () => void;
  removePhone: (index: number) => void;
  updatePhone: (
    index: number,
    field: 'value' | 'isPrimary' | 'type',
    value: string | boolean
  ) => void;
}> = ({ formData, validationErrors, addPhone, removePhone, updatePhone }) => {
  const { tContacts } = useTranslation();
  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <Label>{tContacts('form.phoneNumbers')}</Label>
        <Button type="button" variant="outline" size="sm" onClick={addPhone}>
          <Plus className="h-4 w-4 mr-1" aria-hidden="true" />
          {tContacts('form.addPhone')}
        </Button>
      </div>

      {formData.phones?.map((phone: any, index: number) => (
        <PhoneRow
          key={phone.key}
          phone={phone}
          index={index}
          validationError={validationErrors[`phone-${index}`]}
          onChange={(value) => updatePhone(index, 'value', value)}
          onRemove={() => removePhone(index)}
          removeDisabled={formData.phones?.length === 1}
        />
      ))}
    </div>
  );
};

export default StreamlinedContactForm;
