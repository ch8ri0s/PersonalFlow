// SPDX-License-Identifier: EUPL-1.2
import type { CountryCode } from 'libphonenumber-js';

import { SECURITY_LIMITS } from './limits';
import {
  formatE164ForDisplay,
  parseAndValidate,
} from './internal/phone/parser';
import { fieldZod, isStringInput } from './internal/zod';
import type { Field, FieldOptions, FieldResult } from './types';
import { empty, failOne, ok } from './types';

export interface PhoneCheckOptions extends FieldOptions {
  /**
   * Optional ISO country code (e.g. 'CH', 'FR', 'DE') used when the input
   * lacks a `+CC` prefix. Lets renderer forms accept national-format input
   * (e.g. Swiss `044 668 18 00` or French `01 23 45 67 89`) from users
   * whose locale is known. When omitted, only E.164 inputs validate.
   */
  defaultCountry?: CountryCode;
}

function check(input: unknown, opts: PhoneCheckOptions): FieldResult<string> {
  if (!isStringInput(input)) {
    return opts.required
      ? failOne('required', 'Phone number is required')
      : empty<string>();
  }

  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return opts.required
      ? failOne('required', 'Phone number is required')
      : empty<string>();
  }

  if (trimmed.length > SECURITY_LIMITS.MAX_PHONE_LENGTH) {
    return failOne(
      'length',
      `Phone number exceeds maximum length of ${SECURITY_LIMITS.MAX_PHONE_LENGTH} characters`
    );
  }

  const parsed = parseAndValidate(trimmed, opts.defaultCountry);
  if (!parsed.ok) {
    return failOne('format', parsed.message);
  }

  return ok(parsed.e164);
}

let cachedZod: ReturnType<typeof fieldZod<string>> | null = null;

export const Phone: Field<string> & {
  check(input: unknown, opts: PhoneCheckOptions): FieldResult<string>;
  format(value: string, style?: 'national' | 'international'): string;
} = {
  check,
  get zod() {
    cachedZod ??= fieldZod((i, o) => check(i, o));
    return cachedZod;
  },
  format(value, style = 'international') {
    return formatE164ForDisplay(value, style);
  },
};
