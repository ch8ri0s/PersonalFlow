import React, { useState, useEffect, useCallback } from 'react';
import { motion } from 'framer-motion';
import { User, Mail, FileText } from 'lucide-react';
import {
  Button,
  Input,
  Label,
  Textarea,
  Card,
  CardHeader,
  CardContent,
} from '../../ui';
import { ContactMethodsManager } from './components/ContactMethodsManager';
import { logger } from '../../../utils/logger';
import { useTranslation } from '../../../hooks';

import type { ContactFormData } from '../types';
import type { ContactMethod } from './components/ContactMethodsManager';

/**
 * Form data structure used internally by InformationStep
 * All fields are required with defaults for form state management
 */
interface InformationFormData {
  firstName: string;
  lastName: string;
  jobTitle: string;
  companyName: string;
  notes: string;
  emails: ContactMethod[];
  phones: ContactMethod[];
}

export interface InformationStepProps {
  contactData: ContactFormData;
  mode: 'create' | 'update';
  onNext?: (data: InformationFormData) => void;
  onBack?: () => void;
  onSubmit?: (data: InformationFormData) => void;
  isSubmitting?: boolean;
  hideButtons?: boolean;
  onChange?: (data: Partial<ContactFormData>) => void;
}

export const InformationStep: React.FC<InformationStepProps> = ({
  contactData,
  mode,
  onNext,
  onBack,
  onSubmit,
  isSubmitting = false,
  hideButtons = false,
  onChange,
}) => {
  const { tContacts, tForms, tCommon } = useTranslation();

  // Initialize form data with defaults, then merge contact data
  // Explicit typing ensures compatibility with ContactMethodsManager
  const [formData, setFormData] = useState<InformationFormData>(() => {
    const emails: ContactMethod[] = contactData.emails?.map((e) => ({
      key: globalThis.crypto.randomUUID(),
      value: e.value || '',
      isPrimary: e.isPrimary ?? false,
    })) || [{ key: globalThis.crypto.randomUUID(), value: '', isPrimary: true }];

    const phones: ContactMethod[] = contactData.phones?.map((p) => ({
      key: globalThis.crypto.randomUUID(),
      value: p.value || '',
      isPrimary: p.isPrimary ?? false,
    })) || [{ key: globalThis.crypto.randomUUID(), value: '', isPrimary: true }];

    return {
      firstName: contactData.firstName || contactData.first_name || '',
      lastName: contactData.lastName || contactData.last_name || '',
      jobTitle: contactData.jobTitle || contactData.job_title || '',
      companyName: contactData.companyName || '',
      notes: contactData.notes || '',
      emails,
      phones,
    };
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isValidating, setIsValidating] = useState(false);

  // Update form data when contactData changes
  useEffect(() => {
    setFormData((prev) => {
      // Convert emails/phones to ContactMethod format
      const emails: ContactMethod[] =
        contactData.emails?.map((e) => ({
          key: globalThis.crypto.randomUUID(),
          value: e.value || '',
          isPrimary: e.isPrimary ?? false,
        })) || prev.emails;

      const phones: ContactMethod[] =
        contactData.phones?.map((p) => ({
          key: globalThis.crypto.randomUUID(),
          value: p.value || '',
          isPrimary: p.isPrimary ?? false,
        })) || prev.phones;

      // Ensure default phone entry exists if no phones provided
      const validPhones =
        phones.length === 0 ? [{ key: globalThis.crypto.randomUUID(), value: '', isPrimary: true }] : phones;

      return {
        firstName:
          contactData.firstName || contactData.first_name || prev.firstName,
        lastName:
          contactData.lastName || contactData.last_name || prev.lastName,
        jobTitle:
          contactData.jobTitle || contactData.job_title || prev.jobTitle,
        companyName: contactData.companyName || prev.companyName,
        notes: contactData.notes || prev.notes,
        emails,
        phones: validPhones,
      };
    });
  }, [contactData]);

  const updateField = useCallback(
    (field: string, value: unknown) => {
      const newFormData = {
        ...formData,
        [field]: value,
      };

      setFormData(newFormData);

      // Notify parent of data changes
      onChange?.(newFormData);

      // Clear error when user starts typing
      if (errors[field]) {
        setErrors((prev) => ({
          ...prev,
          [field]: '',
        }));
      }
    },
    [formData, onChange, errors]
  );

  const validateForm = useCallback(() => {
    const newErrors: Record<string, string> = {};

    // Required fields
    if (!formData.firstName?.trim()) {
      newErrors.firstName = tContacts('firstNameRequired');
    }

    if (!formData.lastName?.trim()) {
      newErrors.lastName = tContacts('lastNameRequired');
    }

    // Email validation (optional) - RFC 5322 compliant
    const validEmails =
      formData.emails?.filter((email: any) => email.value?.trim()) || [];
    if (validEmails.length > 0) {
      const invalidEmails = validEmails.filter(
        (email: any) =>
          !/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/.test(
            email.value
          )
      );
      if (invalidEmails.length > 0) {
        newErrors.emails = tForms('validEmails');
      }
    }

    // Phone validation (if provided) - More permissive for international formats
    const validPhones =
      formData.phones?.filter((phone: any) => phone.value?.trim()) || [];
    const invalidPhones = validPhones.filter(
      (phone: any) => !/^[+]?[\d\s\-()]{7,20}$/.test(phone.value)
    );
    if (invalidPhones.length > 0) {
      newErrors.phones = tForms('validPhones');
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [formData, tContacts, tForms]);

  const handleNext = useCallback(async () => {
    setIsValidating(true);

    logger.debug('InformationStep: Validating form', { formData });

    if (validateForm()) {
      logger.debug('InformationStep: Form valid, proceeding', { mode });

      if (mode === 'update') {
        // For update mode, submit directly
        onSubmit?.(formData);
      } else {
        // For create mode, proceed to next step
        onNext?.(formData);
      }
    } else {
      logger.warn('InformationStep: Form validation failed', { errors });
    }

    setIsValidating(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- errors is intentionally excluded to prevent infinite re-renders when validation fails
  }, [formData, validateForm, mode, onNext, onSubmit]);

  const getNextButtonText = () => {
    if (isSubmitting) return tContacts('saving');
    if (isValidating) return tContacts('validating');

    switch (mode) {
      case 'update':
        return tContacts('saveChanges');
      case 'create':
        return tContacts('nextCheckDuplicates');
      default:
        return tCommon('next');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="h-full"
    >
      <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6 h-full">
        {/* Basic Information */}
        <Card className="h-fit">
          <CardHeader>
            <div className="flex items-center space-x-2">
              <User className="w-5 h-5 text-blue-500" />
              <h3 className="text-lg font-semibold">
                {tContacts('basicInformation')}
              </h3>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 gap-4">
              <div>
                <Label htmlFor="firstName">{tContacts('firstName')} *</Label>
                <Input
                  id="firstName"
                  data-testid="basic-info-section-first-name-input"
                  value={formData.firstName}
                  onChange={(e) => updateField('firstName', e.target.value)}
                  className={`bg-[var(--input-background)] ${errors.firstName ? 'border-red-500' : ''}`}
                  placeholder={tContacts('enterFirstName')}
                  aria-required="true"
                  aria-invalid={!!errors.firstName}
                  aria-describedby={
                    errors.firstName ? 'firstName-error' : undefined
                  }
                />
                {errors.firstName && (
                  <p
                    id="firstName-error"
                    role="alert"
                    className="text-sm text-red-600 mt-1"
                  >
                    {errors.firstName}
                  </p>
                )}
              </div>

              <div>
                <Label htmlFor="lastName">{tContacts('lastName')} *</Label>
                <Input
                  id="lastName"
                  data-testid="basic-info-section-last-name-input"
                  value={formData.lastName}
                  onChange={(e) => updateField('lastName', e.target.value)}
                  className={`bg-[var(--input-background)] ${errors.lastName ? 'border-red-500' : ''}`}
                  placeholder={tContacts('enterLastName')}
                  aria-required="true"
                  aria-invalid={!!errors.lastName}
                  aria-describedby={
                    errors.lastName ? 'lastName-error' : undefined
                  }
                />
                {errors.lastName && (
                  <p
                    id="lastName-error"
                    role="alert"
                    className="text-sm text-red-600 mt-1"
                  >
                    {errors.lastName}
                  </p>
                )}
              </div>
            </div>

            <div>
              <Label htmlFor="jobTitle">{tContacts('jobTitle')}</Label>
              <Input
                id="jobTitle"
                data-testid="basic-info-section-job-title-input"
                value={formData.jobTitle}
                onChange={(e) => updateField('jobTitle', e.target.value)}
                className="bg-[var(--input-background)]"
                placeholder={tContacts('enterJobTitle')}
              />
            </div>

            <div>
              <Label htmlFor="companyName">{tContacts('company')}</Label>
              <Input
                id="companyName"
                data-testid="basic-info-section-company-input"
                value={formData.companyName}
                onChange={(e) => updateField('companyName', e.target.value)}
                className="bg-[var(--input-background)]"
                placeholder={tContacts('enterCompanyName')}
              />
            </div>
          </CardContent>
        </Card>

        {/* Contact Methods */}
        <Card className="h-fit">
          <CardHeader>
            <div className="flex items-center space-x-2">
              <Mail className="w-5 h-5 text-green-500" />
              <h3 className="text-lg font-semibold">
                {tContacts('contactMethods')}
              </h3>
            </div>
          </CardHeader>
          <CardContent>
            <ContactMethodsManager
              emails={formData.emails}
              phones={formData.phones}
              onEmailsChange={(emails) => updateField('emails', emails)}
              onPhonesChange={(phones) => updateField('phones', phones)}
              errors={{
                emails: errors.emails,
                phones: errors.phones,
              }}
            />
          </CardContent>
        </Card>

        {/* Notes */}
        <Card className="h-fit xl:col-span-1 lg:col-span-2">
          <CardHeader>
            <div className="flex items-center space-x-2">
              <FileText className="w-5 h-5 text-purple-500" />
              <h3 className="text-lg font-semibold">
                {tContacts('additionalInformation')}
              </h3>
            </div>
          </CardHeader>
          <CardContent>
            <div>
              <Label htmlFor="notes">{tContacts('notes')}</Label>
              <Textarea
                id="notes"
                value={formData.notes}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                  updateField('notes', e.target.value)
                }
                placeholder={tContacts('addNotesAboutContact')}
                rows={3}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Action Buttons */}
      {!hideButtons && (
        <div className="flex justify-between pt-4">
          <div>
            {onBack && (
              <Button variant="outline" onClick={onBack}>
                {tCommon('back')}
              </Button>
            )}
          </div>

          <Button
            onClick={handleNext}
            disabled={isValidating || isSubmitting}
            className="min-w-[200px]"
          >
            {getNextButtonText()}
          </Button>
        </div>
      )}
    </motion.div>
  );
};
