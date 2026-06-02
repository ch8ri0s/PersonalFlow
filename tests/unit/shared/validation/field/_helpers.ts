// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared test helpers for Field module test suites.
 *
 * Every {@link Field} satisfies the same interface, so the required-ness gate
 * and zod-memoization invariants exercise the same shape across Email, Phone,
 * URL, ContactName, Text. Each Field's test file consumes these helpers and
 * adds its field-specific cases (format failures, canonical form, etc.).
 */
import { describe, expect, it } from 'vitest';

import type { Field } from '../../../../../src/shared/validation/field/types';

const DEFAULT_EMPTY_STRING_INPUTS: ReadonlyArray<{
  label: string;
  input: unknown;
}> = [
  { label: 'empty string', input: '' },
  { label: 'whitespace-only string', input: '   ' },
  { label: 'tabs and newlines', input: '\t\n ' },
  { label: 'null', input: null },
  { label: 'undefined', input: undefined },
  { label: 'non-string number', input: 42 },
];

export interface RequirednessGateOptions<T> {
  field: Field<T>;
  /** Override the default empty-input fixtures (e.g. for FileMeta inputs). */
  emptyInputs?: ReadonlyArray<{ label: string; input: unknown }>;
}

/**
 * Asserts the Field's required-ness gate: empty/whitespace/non-string inputs
 * MUST fail with code='required' when `required: true`, and MUST return
 * `{ ok: true, value: null }` when `required: false`. This is the single
 * load-bearing invariant the deepened Field module collapses across all
 * legacy validators.
 */
export function describeRequirednessGate<T>(
  opts: RequirednessGateOptions<T>
): void {
  const { field, emptyInputs = DEFAULT_EMPTY_STRING_INPUTS } = opts;
  describe('required-ness gate (shared)', () => {
    for (const { label, input } of emptyInputs) {
      it(`required=true: ${label} → fail code=required`, () => {
        const r = field.check(input, { required: true });
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.issues[0].code).toBe('required');
      });

      it(`required=false: ${label} → ok value=null`, () => {
        const r = field.check(input, { required: false });
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.value).toBeNull();
      });
    }
  });
}

/** Asserts that `Field.zod` returns the same schema reference across reads. */
export function describeZodMemoization<T>(field: Field<T>): void {
  describe('zod memoization (shared)', () => {
    it('returns the same schema reference across reads', () => {
      expect(field.zod).toBe(field.zod);
    });
  });
}
