// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Per-contact change-detection baseline builders (pure functions).
 *
 * Single shared implementation used by BOTH:
 * - MacContactsChangeDetector — hash-fallback diffing and the full-sync
 *   self-heal seeding pass (#591 fix)
 * - AppleContactsImportSync — writes the same baseline at import /
 *   write-back time so freshly imported contacts are diffable immediately
 *   instead of depending on the detector's next full pass (#591 root fix)
 *
 * The baseline is persisted on `apple_sync_state` as:
 * - `change_token` → deterministic SHA-256 content hash (per-contact; NOT
 *   the store-wide CNChangeHistory token, which lives in settings under
 *   `macContacts.changeHistoryToken`)
 * - `metadata.field_snapshot` → ContactSnapshot for field-level diffs
 *
 * @module contact-baseline
 */

import { createHash } from 'node:crypto';
import type { ContactSnapshot } from '../../../types/sync';
import type { MacContactRecord } from '../native/MacContactsBridge';
import type { AppleContact } from '../types/AppleContactsSyncService.types';

/**
 * Minimal structural subset of MacContactRecord needed to build a baseline.
 * MacContactRecord satisfies it directly; AppleContact converts via
 * appleContactToBaselineRecord().
 */
export type BaselineContactRecord = Pick<
  MacContactRecord,
  'first_name' | 'last_name' | 'organization' | 'job_title' | 'methods'
>;

/** Baseline pair persisted on apple_sync_state. */
export interface ContactBaseline {
  change_token: string;
  field_snapshot: ContactSnapshot;
}

/**
 * Code-unit string comparator (S2871: sort needs an explicit compare fn).
 * Deliberately NOT localeCompare: this ordering feeds the SHA-256 content
 * hash, so it must be deterministic across machines and locales — a
 * locale-aware sort would make identical contacts hash differently.
 */
function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Compute a deterministic SHA-256 hash over normalized, sorted contact fields.
 * Used as fallback when CNChangeHistoryFetchRequest is unavailable.
 */
export function computeContactHash(contact: BaselineContactRecord): string {
  const emails: string[] = [];
  const phones: string[] = [];

  if (contact.methods) {
    for (const m of contact.methods) {
      if (m.method_type === 'email') {
        emails.push(m.value.trim().toLowerCase());
      } else if (m.method_type === 'phone') {
        phones.push(m.value.replaceAll(/\D/g, ''));
      }
    }
  }

  // Sort in place as separate statements — these local arrays are used only
  // here, and keeping the mutation out of the object literal satisfies S3504.
  emails.sort(byCodeUnit);
  phones.sort(byCodeUnit);

  const normalized = {
    given_name: (contact.first_name || '').trim().toLowerCase(),
    family_name: (contact.last_name || '').trim().toLowerCase(),
    organization_name: (contact.organization || '').trim().toLowerCase(),
    job_title: (contact.job_title || '').trim().toLowerCase(),
    emails,
    phones,
  };

  const json = JSON.stringify(normalized);
  return createHash('sha256').update(json).digest('hex');
}

/**
 * Build a ContactSnapshot from a contact record for storage.
 */
export function buildContactSnapshot(
  contact: BaselineContactRecord
): ContactSnapshot {
  const emails: string[] = [];
  const phones: string[] = [];

  if (contact.methods) {
    for (const m of contact.methods) {
      if (m.method_type === 'email') {
        emails.push(m.value);
      } else if (m.method_type === 'phone') {
        phones.push(m.value);
      }
    }
  }

  return {
    given_name: contact.first_name || '',
    family_name: contact.last_name || '',
    organization_name: contact.organization || '',
    job_title: contact.job_title || '',
    emails,
    phones,
  };
}

/**
 * Map an AppleContact (camelCase, internal) to the snake_case record shape
 * the baseline builders consume. Inverse of macRecordToAppleContact for the
 * baseline-relevant fields, so a record round-tripped through the converter
 * hashes identically to the raw bridge record.
 */
export function appleContactToBaselineRecord(
  contact: AppleContact
): BaselineContactRecord {
  return {
    first_name: contact.givenName,
    last_name: contact.familyName,
    organization: contact.organizationName,
    job_title: contact.jobTitle,
    methods: [
      ...(contact.emailAddresses ?? [])
        .filter((e) => typeof e.value === 'string')
        .map((e) => ({ method_type: 'email' as const, value: e.value })),
      ...(contact.phoneNumbers ?? [])
        .filter((p) => typeof p.value === 'string')
        .map((p) => ({ method_type: 'phone' as const, value: p.value })),
    ],
  };
}

/** Build the change_token + field_snapshot pair for a bridge-shaped record. */
export function buildContactBaseline(
  contact: BaselineContactRecord
): ContactBaseline {
  return {
    change_token: computeContactHash(contact),
    field_snapshot: buildContactSnapshot(contact),
  };
}

/** Build the baseline pair for an AppleContact (camelCase, internal). */
export function buildAppleContactBaseline(
  contact: AppleContact
): ContactBaseline {
  return buildContactBaseline(appleContactToBaselineRecord(contact));
}

/**
 * Engine raw-record payload for a Settings / Welcome import.
 *
 * `AppleContactsImportSync` used to persist only `apple_sync_state`. The live
 * engine (`makeDefaultEntityResolver`) keys off `contact_source_records`, so
 * the next CNChangeHistory pass minted a second Contact per ident. The payload
 * shape matches `appleContactToRawRecord` / `extractNormalizedEmails` so Patch
 * B can still re-bind when the engine's per-container ident differs from the
 * unified-card id the list/import path stores.
 */
export function appleContactToEnginePayload(
  contact: AppleContact
): Record<string, unknown> {
  const baseline = appleContactToBaselineRecord(contact);
  return {
    ident: contact.identifier,
    first_name: baseline.first_name ?? null,
    last_name: baseline.last_name ?? null,
    middle_name: contact.middleName ?? null,
    organization: baseline.organization ?? null,
    job_title: baseline.job_title ?? null,
    department: contact.departmentName ?? null,
    note: contact.note ?? null,
    methods: baseline.methods,
  };
}
