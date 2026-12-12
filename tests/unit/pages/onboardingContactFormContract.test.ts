// SPDX-License-Identifier: EUPL-1.2
/**
 * Step 1's contact form against the real create contract (Story 93.6): the
 * payload the form builds, snake-cased by the typed client exactly as
 * `workflowContactClient` does, passes the `kg:workflow:createContact`
 * handler schema and the workflow's own form schema; and the workflow's
 * `was_merged`, camel-cased on the way back, is what the form reads.
 */
import { describe, expect, it } from 'vitest';
import {
  deepTransformKeysToCamel,
  deepTransformKeysToSnake,
} from '../../../src/renderer/src/ipc/transforms';
import { workflowCreateContactSchema } from '../../../src/electron/validation/schemas';
import { createContactFormSchema } from '../../../src/services/kg/schemas/ContactValidationSchemas';
import {
  CONTACT_FIELD_MAX_LENGTH,
  EMPTY_CONTACT_FORM,
  contactSaveOutcome,
  toContactData,
  validateContactForm,
} from '../../../src/renderer/src/pages/onboarding/step1/contactFormModel';

const sent = (values: typeof EMPTY_CONTACT_FORM) =>
  deepTransformKeysToSnake({ contact_data: toContactData(values) });

describe('step 1 contact form ↔ create workflow contract (Story 93.6)', () => {
  it('a form the client accepts is accepted by the handler and the workflow schema', () => {
    const payload = sent({
      firstName: 'Ada',
      lastName: 'Lovelace',
      email: '',
      company: 'Analytical Engines',
      jobTitle: 'Analyst',
    });

    const handler = workflowCreateContactSchema.safeParse(payload);
    expect(handler.success).toBe(true);
    expect(handler.data?.contact_data).toMatchObject({
      first_name: 'Ada',
      last_name: 'Lovelace',
      company: 'Analytical Engines',
      job_title: 'Analyst',
    });
    expect(
      createContactFormSchema().safeParse(handler.data?.contact_data).success
    ).toBe(true);
  });

  it('the inputs stop at the workflow caps, so a full-length value still saves', () => {
    const values = {
      ...EMPTY_CONTACT_FORM,
      firstName: 'A'.repeat(CONTACT_FIELD_MAX_LENGTH.firstName ?? 0),
      lastName: 'L'.repeat(CONTACT_FIELD_MAX_LENGTH.lastName ?? 0),
      company: 'C'.repeat(CONTACT_FIELD_MAX_LENGTH.company ?? 0),
      jobTitle: 'J'.repeat(CONTACT_FIELD_MAX_LENGTH.jobTitle ?? 0),
    };
    expect(validateContactForm(values)).toEqual({});
    const { contact_data } = sent(values) as { contact_data: unknown };
    expect(createContactFormSchema().safeParse(contact_data).success).toBe(
      true
    );
    // One more character is what the workflow refuses.
    const over = sent({ ...values, company: `${values.company}C` }) as {
      contact_data: unknown;
    };
    expect(createContactFormSchema().safeParse(over.contact_data).success).toBe(
      false
    );
  });

  it('reads the workflow’s was_merged once the client camel-cases it', () => {
    const wire = (wasMerged: boolean) =>
      deepTransformKeysToCamel({
        success: true,
        data: { contact: null, was_merged: wasMerged, created_relations: [] },
      });
    expect(contactSaveOutcome(wire(true))).toBe('merged');
    expect(contactSaveOutcome(wire(false))).toBe('added');
  });
});
