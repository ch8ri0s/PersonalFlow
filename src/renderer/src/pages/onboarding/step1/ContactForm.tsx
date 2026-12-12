// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 1's `contact-form` (Story 93.6, FR-L4, UX-DR32, UX-DR36; EXPERIENCE ›
 * Create a contact): replaces the choice rows in the left column.
 *
 * - Form: "Back to choices" at the top, the fields, Save. Focus starts on
 *   First name.
 * - Invalid: a message under each invalid field, focus on the first one; no
 *   save is attempted.
 * - Save failed: an alert above Save; every typed value stays.
 * - Saved: a focused line naming the contact, "Add another" and "Back to
 *   choices". Continue with the count stays in the footer only.
 *
 * Saving goes through the existing create workflow
 * (`kg:workflow:createContact`), which also creates the organisation and the
 * `works_at` link; the graph pane and the footer count follow on `kg:change`.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../../hooks/app/useTranslation';
import { workflowContactClient } from '../../../ipc/clients';
import { logger } from '../../../utils/logger';
import {
  CONTACT_FORM_FIELDS,
  CONTACT_FIELD_MAX_LENGTH,
  EMPTY_CONTACT_FORM,
  REQUIRED_CONTACT_FIELDS,
  contactDisplayName,
  contactSaveOutcome,
  firstInvalidField,
  toContactData,
  validateContactForm,
  type ContactFormErrors,
  type ContactFormField,
  type ContactFormValues,
  type ContactSaveOutcome,
} from './contactFormModel';
import {
  BackToChoicesButton,
  ContactField,
  ContactFormMessage,
  ContactSavedView,
  contactFormButtonClass,
} from './ContactForm.parts';

const KEY = 'onboarding.contacts.createContact';

const FIELD_INPUT: Readonly<
  Record<ContactFormField, { type: 'text' | 'email'; autoComplete: string }>
> = {
  firstName: { type: 'text', autoComplete: 'given-name' },
  lastName: { type: 'text', autoComplete: 'family-name' },
  email: { type: 'email', autoComplete: 'email' },
  company: { type: 'text', autoComplete: 'organization' },
  jobTitle: { type: 'text', autoComplete: 'organization-title' },
};

export interface ContactFormProps {
  /** Back to the choice rows. */
  onBack: () => void;
  /** A contact was stored (or merged into an existing one). */
  onSaved: (outcome: ContactSaveOutcome) => void;
  /** Save is the screen's one primary button while the footer shows Skip. */
  primarySave: boolean;
}

type FocusTarget = ContactFormField | 'saved';

interface Saved {
  outcome: ContactSaveOutcome;
  name: string;
}

/** The form's state, validation, save and focus requests. */
function useContactFormState(onSaved: (outcome: ContactSaveOutcome) => void) {
  const [values, setValues] = useState<ContactFormValues>(EMPTY_CONTACT_FORM);
  const [errors, setErrors] = useState<ContactFormErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [saved, setSaved] = useState<Saved | null>(null);
  // Focus moves after the render that shows its target (an error line, the
  // saved line, a fresh form), so the target's description is already there.
  const [focusRequest, setFocusRequest] = useState<{
    target: FocusTarget;
    seq: number;
  }>({ target: 'firstName', seq: 0 });
  const inputs = useRef<Partial<Record<ContactFormField, HTMLInputElement>>>(
    {}
  );
  const savedLine = useRef<HTMLParagraphElement | null>(null);

  const requestFocus = useCallback((target: FocusTarget) => {
    setFocusRequest((previous) => ({ target, seq: previous.seq + 1 }));
  }, []);

  useEffect(() => {
    const { target } = focusRequest;
    if (target === 'saved') savedLine.current?.focus();
    // eslint-disable-next-line security/detect-object-injection -- target is the closed ContactFormField union
    else inputs.current[target]?.focus();
  }, [focusRequest]);

  const setField = useCallback((field: ContactFormField, value: string) => {
    setValues((previous) => ({ ...previous, [field]: value }));
    setErrors((previous) => {
      // eslint-disable-next-line security/detect-object-injection -- field is the closed ContactFormField union
      if (previous[field] === undefined) return previous;
      const next = { ...previous };
      // eslint-disable-next-line security/detect-object-injection -- field is the closed ContactFormField union
      delete next[field];
      return next;
    });
  }, []);

  const save = async () => {
    if (saving) return;
    const nextErrors = validateContactForm(values);
    setErrors(nextErrors);
    setSaveFailed(false);
    const invalid = firstInvalidField(nextErrors);
    if (invalid) {
      requestFocus(invalid);
      return;
    }
    setSaving(true);
    const outcome = await createContact(values);
    setSaving(false);
    if (!outcome) {
      setSaveFailed(true);
      return;
    }
    setSaved({ outcome, name: contactDisplayName(values) });
    requestFocus('saved');
    onSaved(outcome);
  };

  const addAnother = () => {
    setValues(EMPTY_CONTACT_FORM);
    setErrors({});
    setSaveFailed(false);
    setSaved(null);
    requestFocus('firstName');
  };

  return {
    values,
    errors,
    saving,
    saveFailed,
    saved,
    inputs,
    savedLine,
    setField,
    save,
    addAnother,
  };
}

/** One save through the existing create workflow; null when it failed. */
async function createContact(
  values: ContactFormValues
): Promise<ContactSaveOutcome | null> {
  try {
    const result = await workflowContactClient.createContact({
      contact_data: toContactData(values),
    });
    const outcome = contactSaveOutcome(result);
    if (!outcome) {
      // Shown to the user as one plain sentence (DW-1241). Only the machine
      // code is logged: `result.error` is free text that can echo the typed
      // name, email or company (sensitive data to logs).
      logger.warn('Onboarding: contact save failed', {
        code: result.code ?? 'none',
      });
    }
    return outcome;
  } catch (error) {
    logger.warn('Onboarding: contact save threw', {
      error: error instanceof Error ? error.name : typeof error,
    });
    return null;
  }
}

export const ContactForm: React.FC<ContactFormProps> = ({
  onBack,
  onSaved,
  primarySave,
}) => {
  const { t } = useTranslation();
  const form = useContactFormState(onSaved);
  const backLabel = t(`${KEY}.backToChoices`);

  if (form.saved) {
    return (
      <ContactSavedView
        line={t(`${KEY}.saved.${form.saved.outcome}`, {
          name: form.saved.name,
        })}
        continueHint={t(`${KEY}.saved.continueAvailable`)}
        lineRef={form.savedLine}
        addAnotherLabel={t(`${KEY}.addAnother`)}
        backLabel={backLabel}
        onAddAnother={form.addAnother}
        onBack={onBack}
      />
    );
  }

  return (
    <form
      noValidate
      aria-label={t(`${KEY}.title`)}
      data-testid="create-contact-form"
      className="flex flex-col gap-[16px]"
      onSubmit={(event) => {
        event.preventDefault();
        void form.save();
      }}
    >
      {/* Refused while a save runs: leaving would drop its outcome, and a
          fresh form could save the same person twice. */}
      <BackToChoicesButton
        label={backLabel}
        onClick={form.saving ? undefined : onBack}
        disabled={form.saving}
        testId="create-contact-back"
        className="self-start"
      />
      {CONTACT_FORM_FIELDS.map((field) => {
        // eslint-disable-next-line security/detect-object-injection -- field is the closed ContactFormField union
        const error = form.errors[field];
        const required = REQUIRED_CONTACT_FIELDS.has(field);
        return (
          <ContactField
            key={field}
            id={`create-contact-${field}`}
            label={t(`${KEY}.fields.${field}`)}
            requiredWord={required ? t(`${KEY}.required`) : undefined}
            // eslint-disable-next-line security/detect-object-injection -- field is the closed ContactFormField union
            value={form.values[field]}
            error={error && t(`${KEY}.errors.${field}.${error}`)}
            // eslint-disable-next-line security/detect-object-injection -- field is the closed ContactFormField union
            maxLength={CONTACT_FIELD_MAX_LENGTH[field]}
            onChange={(value) => form.setField(field, value)}
            inputRef={(element) => {
              // eslint-disable-next-line security/detect-object-injection -- field is the closed ContactFormField union
              if (element) form.inputs.current[field] = element;
              // eslint-disable-next-line security/detect-object-injection -- field is the closed ContactFormField union
              else delete form.inputs.current[field];
            }}
            // eslint-disable-next-line security/detect-object-injection -- field is the closed ContactFormField union
            {...FIELD_INPUT[field]}
          />
        );
      })}
      {form.saveFailed && (
        <ContactFormMessage role="alert" testId="create-contact-save-failed">
          {t(`${KEY}.saveFailed`)}
        </ContactFormMessage>
      )}
      <button
        type="submit"
        data-testid="create-contact-save"
        aria-disabled={form.saving ? true : undefined}
        className={`${contactFormButtonClass(primarySave ? 'primary' : 'outline')} self-start`}
      >
        {form.saving ? t(`${KEY}.saving`) : t(`${KEY}.save`)}
      </button>
    </form>
  );
};
