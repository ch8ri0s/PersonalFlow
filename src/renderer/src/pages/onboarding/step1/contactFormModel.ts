// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 1's contact form (Story 93.6, FR-L4): the fields of the former
 * `/onboarding/manual` page, its validation and what a save result means.
 * Pure, so the rules are tested without rendering.
 *
 * Both names are required: the create workflow's default rule
 * (`createContactFormSchema`, 100 characters each), the same as the main
 * app's contact form. The IPC schema does not forward `allow_partial_name`.
 */
import { isValidEmail } from '../../../../../shared/validation/field';

export interface ContactFormValues {
  firstName: string;
  lastName: string;
  email: string;
  company: string;
  jobTitle: string;
}

export type ContactFormField = keyof ContactFormValues;

/** Field order: the form's tab order and the "first invalid field". */
export const CONTACT_FORM_FIELDS: readonly ContactFormField[] = [
  'firstName',
  'lastName',
  'email',
  'company',
  'jobTitle',
];

export const REQUIRED_CONTACT_FIELDS: ReadonlySet<ContactFormField> = new Set([
  'firstName',
  'lastName',
]);

/**
 * The backend's caps (`createContactFormSchema`): names 100 characters
 * (`CONTACT_FORM_NAME_MAX_LENGTH`), company and job title 200
 * (`CONTACT_FORM_MAX_PROFESSIONAL_LENGTH`). Inputs stop there, so a long
 * value never fails the save.
 */
export const CONTACT_FIELD_MAX_LENGTH: Readonly<
  Partial<Record<ContactFormField, number>>
> = {
  firstName: 100,
  lastName: 100,
  company: 200,
  jobTitle: 200,
};

export const EMPTY_CONTACT_FORM: ContactFormValues = {
  firstName: '',
  lastName: '',
  email: '',
  company: '',
  jobTitle: '',
};

/** Translation key suffix of a field's error (`…createContact.errors.*`). */
export type ContactFormError = 'required' | 'emailInvalid';

export type ContactFormErrors = Partial<
  Record<ContactFormField, ContactFormError>
>;

export function validateContactForm(
  values: ContactFormValues
): ContactFormErrors {
  const errors: ContactFormErrors = {};
  for (const field of REQUIRED_CONTACT_FIELDS) {
    // eslint-disable-next-line security/detect-object-injection -- field is the closed ContactFormField union
    if (!values[field].trim()) errors[field] = 'required';
  }
  const email = values.email.trim();
  if (email && !isValidEmail(email)) errors.email = 'emailInvalid';
  return errors;
}

/** The first invalid field in form order, if any. */
export function firstInvalidField(
  errors: ContactFormErrors
): ContactFormField | undefined {
  // eslint-disable-next-line security/detect-object-injection -- field is the closed ContactFormField union
  return CONTACT_FORM_FIELDS.find((field) => errors[field] !== undefined);
}

/**
 * The create payload, camelCase (the typed client snake-cases it). Blank
 * optional fields are left out.
 */
export function toContactData(
  values: ContactFormValues
): Record<string, string | undefined> {
  const optional = (value: string) => value.trim() || undefined;
  return {
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    email: optional(values.email),
    company: optional(values.company),
    jobTitle: optional(values.jobTitle),
  };
}

/** The contact's display name for the saved line. */
export function contactDisplayName(values: ContactFormValues): string {
  return `${values.firstName.trim()} ${values.lastName.trim()}`.trim();
}

/** What a save did: a new contact, or the details merged into an existing one. */
export type ContactSaveOutcome = 'added' | 'merged';

/**
 * Reads `kg:workflow:createContact`'s result (camelCased by the client):
 * `wasMerged` is true when dedup folded the form into an existing contact.
 * Returns null for a failed save.
 */
export function contactSaveOutcome(result: {
  success: boolean;
  data?: unknown;
}): ContactSaveOutcome | null {
  if (!result.success) return null;
  const data = result.data as { wasMerged?: unknown } | null | undefined;
  return data?.wasMerged === true ? 'merged' : 'added';
}
