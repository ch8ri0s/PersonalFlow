// SPDX-License-Identifier: EUPL-1.2
import { SECURITY_LIMITS } from './limits';
import { fieldZod, isStringInput } from './internal/zod';
import type { Field, FieldOptions, FieldResult } from './types';
import { empty, failOne, ok } from './types';

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

function check(input: unknown, opts: FieldOptions): FieldResult<string> {
  if (!isStringInput(input)) {
    return opts.required
      ? failOne('required', 'URL is required')
      : empty<string>();
  }

  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return opts.required
      ? failOne('required', 'URL is required')
      : empty<string>();
  }

  if (trimmed.length > SECURITY_LIMITS.MAX_URL_LENGTH) {
    return failOne(
      'length',
      `URL exceeds maximum length of ${SECURITY_LIMITS.MAX_URL_LENGTH} characters`
    );
  }

  try {
    const parsed = new URL(trimmed);
    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
      return failOne('format', 'URL must use http or https protocol');
    }
    return ok(parsed.toString());
  } catch {
    return failOne('format', 'Invalid URL format');
  }
}

let cachedZod: ReturnType<typeof fieldZod<string>> | null = null;

export const Url: Field<string> = {
  check,
  get zod() {
    cachedZod ??= fieldZod(check);
    return cachedZod;
  },
};
