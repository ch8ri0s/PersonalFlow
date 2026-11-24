// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4: the Summaries Only projection of one entity record:
 * `id, type, name, company` plus a rule-based one-line `summary`, built here
 * from the record itself (no service, no Intelligence call, no LLM).
 */

type Json = Record<string, unknown>;

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

/** The record's display name: `name`, else first + last name. */
export function recordName(record: Json): string | null {
  const name = text(record.name);
  if (name) return name;
  const full = [text(record.first_name), text(record.last_name)]
    .filter((part): part is string => part !== null)
    .join(' ');
  return full === '' ? null : full;
}

/**
 * The one-line summary: "<job title> at <company>", either alone, else the
 * type name ("Contact", "Company", …), else "Record".
 */
export function oneLineSummary(record: Json, type: string | null): string {
  const title = text(record.job_title);
  const company = text(record.company);
  if (title && company) return `${title} at ${company}`;
  return title ?? company ?? type ?? 'Record';
}

/** The Summaries Only shape of a record (redaction applies on top). */
export function summarizeRecord(
  record: Json,
  type: string | null
): Record<string, unknown> {
  return {
    id: record.id ?? null,
    type,
    name: recordName(record),
    company: text(record.company),
    summary: oneLineSummary(record, type),
  };
}
