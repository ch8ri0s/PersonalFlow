// SPDX-License-Identifier: EUPL-1.2
/**
 * Per-type value codec for custom attributes (ADR-0047 decision 3).
 *
 * The only place a raw inbound value becomes typed columns. Every write path
 * (IPC value set, merge carry-over, filter values) goes through it, so a
 * value that reaches `entity_attribute_values` has passed type validation.
 *
 * `null` from `encodeAttributeValue` means "clear the value". Errors are
 * `ValidationError` and never echo the value (values may be personal data).
 */
import { ValidationError } from '../../../utils/errors';
import {
  SUPPORTED_FIELD_TYPES,
  type AttributeScalar,
  type CodecAttribute,
  type EncodedValue,
  type FieldType,
  type SupportedFieldType,
} from './records.types';

export const MAX_TEXT_LENGTH = 10_000;

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isSupportedFieldType(
  type: FieldType
): type is SupportedFieldType {
  return (SUPPORTED_FIELD_TYPES as readonly string[]).includes(type);
}

export function assertSupportedFieldType(
  type: FieldType
): asserts type is SupportedFieldType {
  if (!isSupportedFieldType(type)) {
    throw new ValidationError(`Field type '${type}' is not supported yet`, {
      field_type: type,
    });
  }
}

function invalid(attr: CodecAttribute, reason: string): ValidationError {
  return new ValidationError(`Invalid value for attribute: ${reason}`, {
    attribute_id: attr.id,
    field_type: attr.field_type,
  });
}

function text(value: string): EncodedValue {
  return { value_text: value, value_number: null, value_json: null };
}

/** True for `YYYY-MM-DD` naming a real calendar day (UTC arithmetic only). */
export function isCalendarDate(value: string): boolean {
  const match = ISO_DATE.exec(value);
  if (!match) return false;
  const [year, month, day] = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
  ];
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function encodeString(attr: CodecAttribute, raw: unknown): string | null {
  if (typeof raw !== 'string') throw invalid(attr, 'expected a string');
  const trimmed = raw.trim();
  return trimmed === '' ? null : trimmed;
}

/** Validates a trimmed, non-empty string for one field type. */
type StringRule = (attr: CodecAttribute, value: string) => void;

const STRING_RULES: Readonly<Record<'text' | 'select' | 'date', StringRule>> = {
  text: (attr, value) => {
    if (value.length > MAX_TEXT_LENGTH) {
      throw invalid(attr, `text longer than ${MAX_TEXT_LENGTH} characters`);
    }
  },
  select: (attr, value) => {
    const option = attr.options.find((o) => o.id === value);
    if (option?.is_archived !== 0) {
      throw invalid(attr, 'not a live option of this attribute');
    }
  },
  date: (attr, value) => {
    if (!isCalendarDate(value)) {
      throw invalid(attr, 'expected a YYYY-MM-DD calendar date');
    }
  },
};

/**
 * Encode a raw value for `attr`. Returns `null` to clear. Throws
 * `ValidationError` for a value that does not fit the type, or for a field
 * type this slice does not support.
 */
export function encodeAttributeValue(
  attr: CodecAttribute,
  raw: unknown
): EncodedValue | null {
  assertSupportedFieldType(attr.field_type);
  if (raw === null || raw === undefined) return null;

  if (attr.field_type === 'number') {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      throw invalid(attr, 'expected a finite number');
    }
    return { value_text: null, value_number: raw, value_json: null };
  }
  const value = encodeString(attr, raw);
  if (value === null) return null;
  STRING_RULES[attr.field_type](attr, value);
  return text(value);
}

/** Decode stored columns back to the value the renderer sees. */
export function decodeAttributeValue(
  attr: CodecAttribute,
  row: EncodedValue
): AttributeScalar | null {
  if (attr.field_type === 'number') return row.value_number;
  return row.value_text;
}

/** The codec-encoded scalar written into `field_update` history. */
export function historyValue(
  encoded: EncodedValue | null
): AttributeScalar | null {
  if (encoded === null) return null;
  return encoded.value_number ?? encoded.value_text;
}

/** Equality after normalisation — a no-op write emits nothing (AC-032). */
export function sameEncodedValue(
  a: EncodedValue | null,
  b: EncodedValue | null
): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.value_text === b.value_text &&
    a.value_number === b.value_number &&
    a.value_json === b.value_json
  );
}
