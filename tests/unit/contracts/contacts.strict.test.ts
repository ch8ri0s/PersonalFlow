import {
  ContactCreateInputSchema,
  ContactUpdateArgsSchema,
} from '../../../src/contracts/contacts';

describe('Contact contracts strictness', () => {
  test('ContactCreateInputSchema rejects unknown fields', () => {
    const valid = {
      firstName: 'Ada',
      lastName: 'Lovelace',
      emails: [],
      phones: [],
      tags: [],
    };
    expect(() => ContactCreateInputSchema.parse(valid)).not.toThrow();

    const withUnknown = { ...valid, unknownKey: 'x' } as any;
    expect(() => ContactCreateInputSchema.parse(withUnknown)).toThrow();
  });

  test('ContactUpdateArgsSchema rejects unknown fields inside update data', () => {
    const id = '550e8400-e29b-41d4-a716-446655440000';
    const update = { firstName: 'Grace' };
    expect(() => ContactUpdateArgsSchema.parse([id, update])).not.toThrow();

    const badUpdate = { firstName: 'Grace', sneaky: true } as any;
    // The tuple schema should reject unknown fields for security
    expect(() => ContactUpdateArgsSchema.parse([id, badUpdate])).toThrow();
  });
});
