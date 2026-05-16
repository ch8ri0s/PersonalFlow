// SPDX-License-Identifier: EUPL-1.2
import { z } from 'zod';

import type { FieldOptions, FieldResult } from '../types';

type Checker<T> = (input: unknown, opts: FieldOptions) => FieldResult<T>;

export function fieldZod<T>(check: Checker<T>): z.ZodType<T | null> {
  return z.unknown().transform((raw, ctx) => {
    const result = check(raw, { required: false });
    if (result.ok) return result.value;
    for (const issue of result.issues) {
      ctx.addIssue({
        code: 'custom',
        message: issue.message,
        params: { fieldCode: issue.code },
      });
    }
    return z.NEVER;
  });
}

export function isStringInput(input: unknown): input is string {
  return typeof input === 'string';
}

export function isEmpty(value: string): boolean {
  return value.trim().length === 0;
}
