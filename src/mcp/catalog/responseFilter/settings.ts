// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.4 (D7): a host grant's redaction settings as the response filter
 * applies them. A malformed stored value never stops the call: it resolves
 * strict (`parseRedactionSettings`) and is reported once per host, column
 * and raw value. The report names the host and the column, never the value.
 */
import {
  DEFAULT_REDACTED_FIELDS,
  parseRedactionSettings,
  type RedactionField,
} from '../../../shared/agentSurface/agentHostGrant';

/** What the filter applies to one call. */
export interface ResponseFilterSettings {
  redacted_fields: readonly RedactionField[];
  summaries_only: boolean;
}

/** The slice of a grant row the filter reads (`AgentHostGrantRow` fits). */
export interface GrantRedactionSource {
  host_id: string;
  redacted_fields: unknown;
  summaries_only: unknown;
}

/**
 * Applied when no grant snapshot is available for a call (it cannot happen
 * on a call the gate admitted; the filter then fails closed).
 */
export const STRICTEST_FILTER_SETTINGS: ResponseFilterSettings = {
  redacted_fields: DEFAULT_REDACTED_FIELDS,
  summaries_only: true,
};

/**
 * Story 90.6: which contact-lookup legs an assistant may match on. A kind
 * it never receives (redacted, or every kind under Summaries Only) is never
 * matched, so a search hit cannot reveal a value the response would omit.
 */
export function lookupMatchingFor(settings: ResponseFilterSettings): {
  match_phones: boolean;
  match_emails: boolean;
} {
  const visible = (field: RedactionField): boolean =>
    !settings.summaries_only && !settings.redacted_fields.includes(field);
  return { match_phones: visible('phone'), match_emails: visible('email') };
}

export type GrantSettingsResolver = (
  grant: GrantRedactionSource | null
) => ResponseFilterSettings;

function rawKey(value: unknown): string {
  try {
    return `${typeof value}:${JSON.stringify(value) ?? String(value)}`;
  } catch {
    return `${typeof value}:unserializable`;
  }
}

/**
 * Build a resolver that reports each malformed (host, column, raw value)
 * once through `report`.
 */
export function createGrantSettingsResolver(
  report: (message: string) => void
): GrantSettingsResolver {
  const reported = new Set<string>();
  return (grant) => {
    if (!grant) return STRICTEST_FILTER_SETTINGS;
    const parsed = parseRedactionSettings(grant);
    for (const column of parsed.malformed) {
      const raw =
        column === 'redacted_fields'
          ? grant.redacted_fields
          : grant.summaries_only;
      const key = `${grant.host_id}\u0000${column}\u0000${rawKey(raw)}`;
      if (reported.has(key)) continue;
      reported.add(key);
      try {
        report(
          `Agent host ${grant.host_id}: stored ${column} is malformed; the strict default applies`
        );
      } catch {
        // A failing logger never fails the call.
      }
    }
    return {
      redacted_fields: parsed.redacted_fields,
      summaries_only: parsed.summaries_only,
    };
  };
}
