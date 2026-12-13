/**
 * DW-1132 review: one email rule for the CSV validate step and the import
 * engine. A row the validate step flags never writes, whatever the
 * duplicate handling, because `validateItem` refuses it before the
 * duplicate lookup.
 */
import { describe, it, expect } from 'vitest';
import {
  emailFormatProblem,
  validateItem,
} from '../../../../../../src/services/kg/workflows/bulkImport/BulkImportValidation';
import { ValidationService } from '../../../../../../src/services/kg/workflows/ValidationService';

describe('emailFormatProblem (DW-1132 review)', () => {
  it('accepts no email, a blank one and a valid one', () => {
    expect(emailFormatProblem(undefined)).toBeNull();
    expect(emailFormatProblem(null)).toBeNull();
    expect(emailFormatProblem('   ')).toBeNull();
    expect(emailFormatProblem(' Ada@Example.org ')).toBeNull();
  });

  it('names the problem with an invalid email', () => {
    expect(emailFormatProblem('not-an-email')).toBe(
      'Email must contain an @ symbol'
    );
  });

  it('is the rule the validate step reports', () => {
    const validate = new ValidationService({} as never, {} as never);
    for (const email of [
      'not-an-email',
      'a@b',
      'ada@example.org',
      ' A@B.CO ',
    ]) {
      const step = validate.validateEmailAddress(email);
      expect(step.success ? null : step.error).toBe(emailFormatProblem(email));
    }
  });
});

describe('validateItem email check (DW-1132 review)', () => {
  it('refuses a contact with an invalid email, naming the problem and the value', () => {
    expect(() =>
      validateItem(
        {
          entity_type: 'Contact',
          data: { first_name: 'Katherine', email: 'not-an-email' },
        },
        0,
        { refuse_invalid_email: true }
      )
    ).toThrow('Email must contain an @ symbol: not-an-email');
  });

  it('leaves the email to createEntity when the run does not ask for the CSV rule (vCard)', () => {
    for (const email of ['dev@localhost', 'a@b.c', 'a..b@x.com']) {
      expect(() =>
        validateItem(
          { entity_type: 'Contact', data: { first_name: 'Ada', email } },
          0
        )
      ).not.toThrow();
    }
  });

  it('lets a contact with a valid or no email through', () => {
    expect(() =>
      validateItem(
        {
          entity_type: 'Contact',
          data: { first_name: 'Ada', email: 'a@b.co' },
        },
        0
      )
    ).not.toThrow();
    expect(() =>
      validateItem({ entity_type: 'Contact', data: { first_name: 'Ada' } }, 0)
    ).not.toThrow();
  });
});
