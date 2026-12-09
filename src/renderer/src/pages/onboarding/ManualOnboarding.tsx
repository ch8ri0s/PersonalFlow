// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, AlertCircle, UserPlus } from 'lucide-react';
import { useTranslation } from '../../hooks/app/useTranslation';
import { useOnboarding } from '../../hooks/app/useOnboarding';
import { useUIStore } from '../../stores/uiStore';
import { workflowContactClient } from '../../ipc/clients';
import { isValidEmail } from '../../../../shared/validation/field';
import { ONBOARDING_STEP_ROUTES } from './frame/onboardingSteps';

type FormState = 'form' | 'success' | 'error';

interface FormData {
  firstName: string;
  lastName: string;
  email: string;
  company: string;
  jobTitle: string;
}

interface FormErrors {
  firstName?: string;
  email?: string;
}

const INITIAL_FORM_DATA: FormData = {
  firstName: '',
  lastName: '',
  email: '',
  company: '',
  jobTitle: '',
};

/**
 * ManualOnboarding page — renders OUTSIDE the AppShell (no sidebar, no header).
 * Provides a simplified contact creation form for onboarding.
 * States: form -> success (with add another / continue) or error (with retry).
 */
export const ManualOnboarding: React.FC = () => {
  const navigate = useNavigate();
  // Exits into shell routes leave a stored Graph mode (Story 86.7).
  const navigateClassic = useUIStore((state) => state.navigateClassic);
  const { t } = useTranslation();
  const { completeOnboarding, updateStep } = useOnboarding();

  const [formState, setFormState] = useState<FormState>('form');
  const [formData, setFormData] = useState<FormData>(INITIAL_FORM_DATA);
  const [errors, setErrors] = useState<FormErrors>({});
  const [saving, setSaving] = useState(false);
  const [contactsCreated, setContactsCreated] = useState(0);

  // Track onboarding step — fire once on mount only
  useEffect(() => {
    updateStep(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const validate = useCallback((): boolean => {
    const newErrors: FormErrors = {};

    if (!formData.firstName.trim()) {
      newErrors.firstName = t('onboarding.manual.validation.nameRequired');
    }

    if (formData.email.trim() && !isValidEmail(formData.email.trim())) {
      newErrors.email = t('onboarding.manual.validation.emailInvalid');
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  }, [formData.firstName, formData.email, t]);

  const submitContact = useCallback(async () => {
    setSaving(true);
    try {
      const result = await workflowContactClient.createContact({
        contact_data: {
          firstName: formData.firstName.trim(),
          lastName: formData.lastName.trim() || undefined,
          email: formData.email.trim() || undefined,
          company: formData.company.trim() || undefined,
          jobTitle: formData.jobTitle.trim() || undefined,
        },
      });

      if (result.success) {
        setContactsCreated((prev) => prev + 1);
        setFormState('success');
      } else {
        setFormState('error');
      }
    } catch {
      setFormState('error');
    } finally {
      setSaving(false);
    }
  }, [formData]);

  const handleSubmit = useCallback(async () => {
    if (!validate()) return;
    await submitContact();
  }, [validate, submitContact]);

  const handleRetry = useCallback(() => {
    setFormState('form');
  }, []);

  const handleAddAnother = useCallback(() => {
    setFormData(INITIAL_FORM_DATA);
    setErrors({});
    setFormState('form');
  }, []);

  // Story 93.3: the interim "Create a contact" way in returns to step 1,
  // whose footer then offers "Continue with {count} contacts".
  const handleContinue = useCallback(() => {
    navigate(ONBOARDING_STEP_ROUTES[1]);
  }, [navigate]);

  const handleBack = useCallback(() => {
    navigate('/welcome');
  }, [navigate]);

  const handleSkip = useCallback(async () => {
    try {
      await completeOnboarding();
    } catch {
      // Best-effort — navigate even if backend fails
    }
    navigateClassic('/dashboard');
  }, [completeOnboarding, navigateClassic]);

  const handleFieldChange = useCallback(
    (field: keyof FormData) => (e: React.ChangeEvent<HTMLInputElement>) => {
      setFormData((prev) => ({ ...prev, [field]: e.target.value }));
      // Clear field error when user starts typing
      if (errors[field as keyof FormErrors]) {
        setErrors((prev) => ({ ...prev, [field]: undefined }));
      }
    },
    [errors]
  );

  // ── Error State ───────────────────────────────────────────────────────
  if (formState === 'error') {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6"
        style={{ background: 'var(--gradient-hero)' }}
      >
        <div className="w-full max-w-md text-center">
          <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center mx-auto mb-6">
            <AlertCircle
              className="w-8 h-8 text-destructive"
              aria-hidden="true"
            />
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2">
            {t('onboarding.manual.error.title')}
          </h1>
          <p className="text-muted-foreground mb-8">
            {t('onboarding.manual.error.message')}
          </p>
          <button
            onClick={handleRetry}
            className="inline-flex items-center justify-center rounded-md bg-primary px-6 py-3 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
          >
            {t('onboarding.manual.error.retry')}
          </button>
        </div>
      </div>
    );
  }

  // ── Success State ─────────────────────────────────────────────────────
  if (formState === 'success') {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6"
        style={{ background: 'var(--gradient-hero)' }}
      >
        <div className="w-full max-w-md text-center">
          <div className="w-16 h-16 rounded-full bg-success-100 dark:bg-success-950/30 flex items-center justify-center mx-auto mb-6">
            <CheckCircle2
              className="w-8 h-8 text-success-600 dark:text-success-400"
              aria-hidden="true"
            />
          </div>
          <h1 className="text-2xl font-bold text-foreground mb-2">
            {t('onboarding.manual.success.title')}
          </h1>
          <p className="text-muted-foreground mb-2">
            {t('onboarding.manual.success.message')}
          </p>
          <p className="text-sm text-muted-foreground mb-8">
            {t('onboarding.manual.success.contactSummary', {
              name: `${formData.firstName} ${formData.lastName}`.trim(),
              count: contactsCreated,
            })}
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              onClick={handleAddAnother}
              className="inline-flex items-center justify-center rounded-md border border-border bg-card px-6 py-3 text-sm font-medium text-foreground hover:bg-accent transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
            >
              {t('onboarding.manual.addAnother')}
            </button>
            <button
              onClick={handleContinue}
              className="inline-flex items-center justify-center rounded-md px-6 py-3 text-sm font-medium text-white hover:opacity-90 transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
              style={{ background: '#FA9819' }}
            >
              {t('onboarding.manual.continue')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Form State ────────────────────────────────────────────────────────
  return (
    <div
      className="min-h-screen flex flex-col items-center justify-center p-6"
      style={{ background: 'var(--gradient-hero)' }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-border backdrop-blur-sm p-8"
        style={{
          background: 'color-mix(in srgb, var(--card) 70%, transparent)',
        }}
      >
        {/* Header */}
        <div className="mb-8 text-center">
          <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center mx-auto mb-4">
            <UserPlus className="w-7 h-7 text-primary" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground mb-2">
            {t('onboarding.manual.title')}
          </h1>
          <p className="text-muted-foreground">
            {t('onboarding.manual.subtitle')}
          </p>
        </div>

        {/* Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSubmit();
          }}
          className="space-y-4"
          noValidate
        >
          {/* First Name (required) */}
          <div>
            <label
              htmlFor="onboarding-firstName"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t('onboarding.manual.fields.firstName')}
              <span className="text-destructive ml-1" aria-hidden="true">
                *
              </span>
            </label>
            <input
              id="onboarding-firstName"
              type="text"
              value={formData.firstName}
              onChange={handleFieldChange('firstName')}
              placeholder={t('onboarding.manual.fields.firstNamePlaceholder')}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
              aria-required="true"
              aria-invalid={!!errors.firstName}
              aria-describedby={
                errors.firstName ? 'firstName-error' : undefined
              }
              autoFocus
            />
            {errors.firstName && (
              <p
                id="firstName-error"
                className="mt-1 text-sm text-destructive"
                role="alert"
              >
                {errors.firstName}
              </p>
            )}
          </div>

          {/* Last Name */}
          <div>
            <label
              htmlFor="onboarding-lastName"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t('onboarding.manual.fields.lastName')}
            </label>
            <input
              id="onboarding-lastName"
              type="text"
              value={formData.lastName}
              onChange={handleFieldChange('lastName')}
              placeholder={t('onboarding.manual.fields.lastNamePlaceholder')}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
            />
          </div>

          {/* Email */}
          <div>
            <label
              htmlFor="onboarding-email"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t('onboarding.manual.fields.email')}
            </label>
            <input
              id="onboarding-email"
              type="email"
              value={formData.email}
              onChange={handleFieldChange('email')}
              placeholder={t('onboarding.manual.fields.emailPlaceholder')}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'email-error' : undefined}
            />
            {errors.email && (
              <p
                id="email-error"
                className="mt-1 text-sm text-destructive"
                role="alert"
              >
                {errors.email}
              </p>
            )}
          </div>

          {/* Company */}
          <div>
            <label
              htmlFor="onboarding-company"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t('onboarding.manual.fields.company')}
            </label>
            <input
              id="onboarding-company"
              type="text"
              value={formData.company}
              onChange={handleFieldChange('company')}
              placeholder={t('onboarding.manual.fields.companyPlaceholder')}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
            />
          </div>

          {/* Job Title */}
          <div>
            <label
              htmlFor="onboarding-jobTitle"
              className="block text-sm font-medium text-foreground mb-1.5"
            >
              {t('onboarding.manual.fields.jobTitle')}
            </label>
            <input
              id="onboarding-jobTitle"
              type="text"
              value={formData.jobTitle}
              onChange={handleFieldChange('jobTitle')}
              placeholder={t('onboarding.manual.fields.jobTitlePlaceholder')}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2"
            />
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            disabled={saving}
            className="w-full inline-flex items-center justify-center rounded-md px-6 py-3 text-sm font-medium text-white hover:opacity-90 transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ background: '#FA9819' }}
          >
            {saving
              ? t('onboarding.manual.saving')
              : t('onboarding.manual.saveButton')}
          </button>
        </form>

        {/* Navigation Links */}
        <div className="mt-6 flex items-center justify-between">
          <button
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 rounded"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            {t('onboarding.manual.backToWelcome')}
          </button>
          <button
            onClick={handleSkip}
            className="text-sm text-muted-foreground underline-offset-4 hover:underline hover:text-foreground transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 rounded"
          >
            {t('onboarding.manual.skip')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ManualOnboarding;
