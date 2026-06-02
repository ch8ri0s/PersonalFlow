// SPDX-License-Identifier: EUPL-1.2
import { SECURITY_LIMITS } from './limits';
import { fieldZod, isStringInput } from './internal/zod';
import type { Field, FieldOptions, FieldResult } from './types';
import { empty, failOne, ok } from './types';

const WHITESPACE_RUN = /\s+/g;
const DANGEROUS = /[<>"\\]/;

function check(input: unknown, opts: FieldOptions): FieldResult<string> {
  if (!isStringInput(input)) {
    return opts.required
      ? failOne('required', 'Name is required')
      : empty<string>();
  }

  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return opts.required
      ? failOne('required', 'Name is required')
      : empty<string>();
  }

  if (trimmed.length > SECURITY_LIMITS.MAX_NAME_LENGTH) {
    return failOne(
      'length',
      `Name exceeds maximum length of ${SECURITY_LIMITS.MAX_NAME_LENGTH} characters`
    );
  }

  if (DANGEROUS.test(trimmed)) {
    return failOne('unsafe', 'Name contains disallowed characters');
  }

  return ok(trimmed.replace(WHITESPACE_RUN, ' '));
}

let cachedZod: ReturnType<typeof fieldZod<string>> | null = null;

export const ContactName: Field<string> = {
  check,
  get zod() {
    cachedZod ??= fieldZod(check);
    return cachedZod;
  },
};
