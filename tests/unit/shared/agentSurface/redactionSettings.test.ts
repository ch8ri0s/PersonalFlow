// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4: the redaction vocabulary and `parseRedactionSettings`, the one
 * reading of a host's `redacted_fields` / `summaries_only` for every layer.
 * A malformed `redacted_fields` resolves to the four default kinds, a
 * malformed `summaries_only` to ON (D7).
 */
import { describe, it, expect } from 'vitest';
import {
  DEFAULT_REDACTED_FIELDS,
  REDACTION_FIELDS,
  isRedactionField,
  parseRedactionSettings,
} from '../../../../src/shared/agentSurface/agentHostGrant';

describe('redaction vocabulary (72.4)', () => {
  it('is the closed set email | phone | notes | observations, all redacted by default', () => {
    expect(REDACTION_FIELDS).toEqual([
      'email',
      'phone',
      'notes',
      'observations',
    ]);
    expect(DEFAULT_REDACTED_FIELDS).toEqual(REDACTION_FIELDS);
    expect(isRedactionField('email')).toBe(true);
    expect(isRedactionField('emails')).toBe(false);
    expect(isRedactionField(3)).toBe(false);
  });
});

describe('parseRedactionSettings', () => {
  it('passes valid values through, deduplicated, in vocabulary order', () => {
    expect(
      parseRedactionSettings({
        redacted_fields: ['notes', 'email', 'notes'],
        summaries_only: false,
      })
    ).toEqual({
      redacted_fields: ['email', 'notes'],
      summaries_only: false,
      malformed: [],
    });
  });

  it('accepts an empty list (nothing redacted) and the stored 0/1 integer', () => {
    expect(
      parseRedactionSettings({ redacted_fields: [], summaries_only: 1 })
    ).toEqual({ redacted_fields: [], summaries_only: true, malformed: [] });
    expect(
      parseRedactionSettings({
        redacted_fields: '["phone"]',
        summaries_only: 0,
      })
    ).toEqual({
      redacted_fields: ['phone'],
      summaries_only: false,
      malformed: [],
    });
  });

  it.each([
    ['not JSON', 'x'],
    ['JSON that is not an array', '{}'],
    ['a non-string member', [1]],
    ['an unknown kind', ['email', 'foo']],
    ['null', null],
    ['the repository malformed wrapper', { malformed: '["email"' }],
    ['undefined', undefined],
  ])(
    'resolves a malformed redacted_fields (%s) to the four defaults',
    (_label, value) => {
      const settings = parseRedactionSettings({
        redacted_fields: value,
        summaries_only: false,
      });
      expect(settings.redacted_fields).toEqual([...DEFAULT_REDACTED_FIELDS]);
      expect(settings.malformed).toEqual(['redacted_fields']);
      expect(settings.summaries_only).toBe(false);
    }
  );

  it.each([
    ['7', 7],
    ['a string', 'true'],
    ['null', null],
  ])(
    'resolves a malformed summaries_only (%s) to ON, the strict side',
    (_label, value) => {
      const settings = parseRedactionSettings({
        redacted_fields: [],
        summaries_only: value,
      });
      expect(settings.summaries_only).toBe(true);
      expect(settings.malformed).toEqual(['summaries_only']);
      expect(settings.redacted_fields).toEqual([]);
    }
  );

  it('reports both columns when both are malformed', () => {
    expect(
      parseRedactionSettings({ redacted_fields: 'x', summaries_only: 7 })
    ).toEqual({
      redacted_fields: [...DEFAULT_REDACTED_FIELDS],
      summaries_only: true,
      malformed: ['redacted_fields', 'summaries_only'],
    });
  });
});
