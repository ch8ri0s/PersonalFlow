// SPDX-License-Identifier: EUPL-1.2
import { checkEmailStructure } from './internal/email/structure';
import { fieldZod, isStringInput } from './internal/zod';
import type { Field, FieldOptions, FieldResult } from './types';
import { empty, failOne, ok } from './types';

function check(input: unknown, opts: FieldOptions): FieldResult<string> {
  if (!isStringInput(input)) {
    return opts.required
      ? failOne('required', 'Email is required')
      : empty<string>();
  }

  const trimmed = input.trim();
  if (trimmed.length === 0) {
    return opts.required
      ? failOne('required', 'Email is required')
      : empty<string>();
  }

  const lowered = trimmed.toLowerCase();
  const structureFailure = checkEmailStructure(lowered);
  if (structureFailure) {
    return failOne(structureFailure.code, structureFailure.message);
  }

  return ok(lowered);
}

let cachedZod: ReturnType<typeof fieldZod<string>> | null = null;

export const Email: Field<string> = {
  check,
  get zod() {
    cachedZod ??= fieldZod(check);
    return cachedZod;
  },
};
