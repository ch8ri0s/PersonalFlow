// SPDX-License-Identifier: EUPL-1.2
import type { z } from 'zod';

export interface FieldOptions {
  required: boolean;
}

export type FieldIssueCode =
  | 'required'
  | 'format'
  | 'length'
  | 'unsupported'
  | 'unsafe';

export interface FieldIssue {
  code: FieldIssueCode;
  message: string;
}

export type FieldResult<T> =
  | { ok: true; value: T; issues: readonly [] }
  | { ok: true; value: null; issues: readonly [] }
  | { ok: false; value: null; issues: readonly FieldIssue[] };

export interface Field<T> {
  check(input: unknown, opts: FieldOptions): FieldResult<T>;
  readonly zod: z.ZodType<T | null>;
}

export function ok<T>(value: T): FieldResult<T> {
  return { ok: true, value, issues: [] };
}

export function empty<T>(): FieldResult<T> {
  return { ok: true, value: null, issues: [] };
}

export function fail<T>(issues: readonly FieldIssue[]): FieldResult<T> {
  return { ok: false, value: null, issues };
}

export function failOne<T>(
  code: FieldIssueCode,
  message: string
): FieldResult<T> {
  return fail([{ code, message }]);
}
