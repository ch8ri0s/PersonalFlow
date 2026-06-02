// SPDX-License-Identifier: EUPL-1.2
import { SECURITY_LIMITS } from './limits';
import { fieldZod, isStringInput } from './internal/zod';
import type { Field, FieldOptions, FieldResult } from './types';
import { empty, failOne, ok } from './types';

export interface TextOptions {
  maxLength?: number;
  minLength?: number;
}

export function makeText(opts: TextOptions = {}): Field<string> {
  const maxLength = opts.maxLength ?? SECURITY_LIMITS.MAX_TEXT_LENGTH;
  const minLength = opts.minLength ?? 0;

  function check(input: unknown, callOpts: FieldOptions): FieldResult<string> {
    if (!isStringInput(input)) {
      return callOpts.required
        ? failOne('required', 'Text is required')
        : empty<string>();
    }

    const trimmed = input.trim();
    if (trimmed.length === 0) {
      return callOpts.required
        ? failOne('required', 'Text is required')
        : empty<string>();
    }

    if (trimmed.length > maxLength) {
      return failOne(
        'length',
        `Text exceeds maximum length of ${maxLength} characters`
      );
    }

    if (trimmed.length < minLength) {
      return failOne(
        'length',
        `Text is shorter than minimum length of ${minLength} characters`
      );
    }

    return ok(trimmed);
  }

  let cachedZod: ReturnType<typeof fieldZod<string>> | null = null;

  return {
    check,
    get zod() {
      cachedZod ??= fieldZod(check);
      return cachedZod;
    },
  };
}

export const Text = makeText();
