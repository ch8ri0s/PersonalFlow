// HIDDEN TEST — never shown to candidate models.
import { describe, it, expect } from 'vitest';
import {
  camelToSnake,
  snakeToCamel,
  deepTransformKeysToSnake,
  deepTransformKeysToCamel,
} from './transforms';

describe('IPC key transforms', () => {
  it('transforms single keys both ways', () => {
    expect(camelToSnake('linkedinUrl')).toBe('linkedin_url');
    expect(snakeToCamel('linkedin_url')).toBe('linkedinUrl');
  });

  it('recurses into arrays of objects when going camel -> snake', () => {
    const input = {
      firstName: 'Ada',
      contactMethods: [
        { isPrimary: true, phoneNumber: '079' },
        { isPrimary: false, phoneNumber: '078' },
      ],
    };
    expect(deepTransformKeysToSnake(input)).toEqual({
      first_name: 'Ada',
      contact_methods: [
        { is_primary: true, phone_number: '079' },
        { is_primary: false, phone_number: '078' },
      ],
    });
  });

  it('recurses into arrays of objects when going snake -> camel', () => {
    const input = {
      first_name: 'Ada',
      contact_methods: [{ is_primary: true, phone_number: '079' }],
    };
    expect(deepTransformKeysToCamel(input)).toEqual({
      firstName: 'Ada',
      contactMethods: [{ isPrimary: true, phoneNumber: '079' }],
    });
  });

  it('round-trips a nested payload with arrays losslessly', () => {
    const original = {
      firstName: 'Ada',
      linkedinUrl: 'u',
      contactMethods: [
        { isPrimary: true, phoneNumber: '079', labels: ['home', 'work'] },
        { isPrimary: false, phoneNumber: '078' },
      ],
      nested: { deepValue: { evenDeeper: 42 } },
    };
    const roundTripped = deepTransformKeysToCamel(
      deepTransformKeysToSnake(original)
    );
    expect(roundTripped).toEqual(original);
  });

  it('leaves primitive array elements untouched', () => {
    expect(deepTransformKeysToSnake({ tagList: ['aB', 'cD'] })).toEqual({
      tag_list: ['aB', 'cD'],
    });
    expect(deepTransformKeysToCamel({ tag_list: ['aB', 'cD'] })).toEqual({
      tagList: ['aB', 'cD'],
    });
  });
});
