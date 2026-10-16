// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Apple write-back: the emails/phones diff (Story 53.7 AC2), extracted from
 * `AppleContactsWriteBack.ts` (which re-exports its public names) to keep
 * that module under its size limit. Pure apart from the injected hydration
 * port.
 */
import type { Entity } from '../../../services/kg/EntityService.types';
import type {
  ContactHydrationService,
  HydratedEmail,
  HydratedPhone,
} from '../../../services/kg/contacts/ContactHydrationService';
import type { MacContactRecord } from '../native/MacContactsBridge';

/** Apple's WRITE-side shape for one labeled email/phone entry -- what the
 * Swift helper's `applyFields()` reads under `fields.emails`/`fields.phones`
 * (main.swift `applyFields`): `{label, value}`. Distinct from the READ-side
 * `MacContactRecord.methods` shape (`{method_type, subtype, value}`). */
export interface AppleLabeledValue {
  label: string;
  value: string;
}

/** Structural pick of `ContactHydrationService` (never a concrete import of
 * the class) so unit tests inject a plain fake -- same pattern as
 * `AppleSyncUploadPort` below. Resolves a contact's `has_email`/`has_phone`
 * KG relations into `properties.emails`/`properties.phones`
 * (`HydratedEmail[]`/`HydratedPhone[]`). */
export type ContactHydrationPort = Pick<
  ContactHydrationService,
  'hydrateContact'
>;

const DEFAULT_APPLE_LABEL = 'other';
const KNOWN_APPLE_LABELS = new Set(['work', 'home', 'mobile', 'main']);

/** Maps a KG contact-method `type` (has_email/has_phone relation
 * `properties.type`) to the label PersonalFLOW assigns a BRAND NEW Apple
 * entry it creates. Only ever used for entries Apple doesn't already have --
 * an entry that already exists on the Apple side keeps whatever label it
 * already has (see `mergeApple*`), so this never coerces or drops an
 * existing/custom Apple label (AC2: "unknown labels preserved"). */
export function mapKgTypeToAppleLabel(type: string | undefined): string {
  return type && KNOWN_APPLE_LABELS.has(type) ? type : DEFAULT_APPLE_LABEL;
}

/** Normalized match key for an email (case/whitespace-insensitive). Exported
 * so {@link module:plugins/apple-contacts/sync/AppleWriteBackTap} projects the
 * SAME union semantics against the stored raw-record `methods` shape. */
export function normalizeEmailKey(value: string): string {
  return value.trim().toLowerCase();
}

/** Normalized match key for a phone (digits + leading `+` only, so cosmetic
 * punctuation/spacing never counts as a different number). Exported for the
 * tap, as with {@link normalizeEmailKey}. */
export function normalizePhoneKey(value: string): string {
  return value.replaceAll(/[^\d+]/g, '');
}

/** Current Apple-side labeled values for one method family, read out of
 * `MacContactRecord.methods` (the READ shape). */
function currentAppleLabeledValues(
  appleContact: MacContactRecord,
  methodType: 'email' | 'phone'
): AppleLabeledValue[] {
  return (appleContact.methods ?? [])
    .filter((m) => m.method_type === methodType)
    .map((m) => ({ label: m.subtype ?? DEFAULT_APPLE_LABEL, value: m.value }));
}

/**
 * ADDITIVE UNION (Story 53.7 F2) of the Apple-side array for one method
 * family. Because the Swift `applyFields()` REPLACES the whole
 * `emailAddresses`/`phoneNumbers` array (main.swift), the returned list must
 * be the COMPLETE desired set. The rules:
 *
 *  1. EVERY current Apple entry is preserved byte-for-byte -- both its label
 *     AND its raw value. Two current entries that normalize to the SAME value
 *     under DIFFERENT labels are BOTH kept (the old Map-by-key collapsed them,
 *     silently dropping all but the last -- F2c).
 *  2. Only KG entries whose normalized value is NOT already on the Apple side
 *     are appended, with a KG-derived label (`mapKgTypeToAppleLabel`).
 *  3. An empty `desired` (KG has no entries for this family) therefore returns
 *     `current` unchanged -- the family is NEVER cleared, even when hydration
 *     genuinely found zero KG entries (F2b).
 *
 * Deletion propagation (KG dropping an entry -> removing it from Apple) is
 * intentionally OUT OF SCOPE: an Apple-only entry KG lacks is preserved, not
 * removed (F2a). The union differs from `current` iff at least one addition
 * was made, so `labeledValuesEqual(current, union)` gates the write.
 */
function mergeApple(
  current: AppleLabeledValue[],
  desired: Array<{ value: string; type: string }>,
  normalizeKey: (value: string) => string
): AppleLabeledValue[] {
  const presentKeys = new Set(
    current.map((entry) => normalizeKey(entry.value))
  );
  const additions: AppleLabeledValue[] = [];
  for (const { value, type } of desired) {
    const key = normalizeKey(value);
    if (presentKeys.has(key)) continue; // already on the Apple side
    presentKeys.add(key); // de-dupe within the KG additions themselves too
    additions.push({ value, label: mapKgTypeToAppleLabel(type) });
  }
  return [...current, ...additions];
}

/** Deterministic code-unit comparator (identical to the default string sort,
 * made explicit for Sonar S2871). NOT `localeCompare`, which is
 * locale-dependent and breaks determinism across environments. */
function byCodeUnit(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Order-independent equality for two labeled-value arrays (value+label
 * pairs). */
function labeledValuesEqual(
  a: AppleLabeledValue[],
  b: AppleLabeledValue[]
): boolean {
  if (a.length !== b.length) return false;
  const key = (v: AppleLabeledValue) => `${v.value} ${v.label}`;
  const sortedA = a.map(key).sort(byCodeUnit);
  const sortedB = b.map(key).sort(byCodeUnit);
  return sortedA.every((k, i) => k === sortedB[i]);
}

/** Hydrated emails/phones for one contact, or `null` when there is no
 * source to consult (hydration port not wired, or hydration failed) --
 * `null` means "never touch these families", the same safe default as an
 * absent `connector`. An empty (but non-null) family means the port WAS
 * consulted and genuinely found zero KG-side entries. */
export type HydratedContactMethods = {
  emails: HydratedEmail[];
  phones: HydratedPhone[];
};

export async function fetchHydratedContactMethods(
  deps: { contactHydration?: ContactHydrationPort | null },
  entity: Entity
): Promise<HydratedContactMethods | null> {
  if (!deps.contactHydration) return null;
  const result = await deps.contactHydration.hydrateContact(entity);
  if (!result.success || !result.data) return null;
  const props = (result.data.properties || {}) as Record<string, unknown>;
  return {
    emails: Array.isArray(props.emails)
      ? (props.emails as HydratedEmail[])
      : [],
    phones: Array.isArray(props.phones)
      ? (props.phones as HydratedPhone[])
      : [],
  };
}

/**
 * Story 53.7 AC2: diffs a contact's KG-hydrated emails/phones against the
 * current Apple contact and returns the write payload for changed families
 * ONLY -- `hydrated: null` (port not wired / hydration failed) yields no
 * changes at all, so an unmanaged family is never cleared on the Apple side.
 * Postal addresses are NOT diffed here: PersonalFLOW has no KG-side address
 * storage today (no `has_address` relation/entity type exists anywhere in
 * the codebase), so there is nothing to diff against yet -- see the
 * "Swift status" note in this story's completion notes.
 */
export function computeContactMethodsDiff(
  appleContact: MacContactRecord,
  hydrated: HydratedContactMethods | null
): {
  changedFields: Partial<Pick<MacContactRecord, 'emails' | 'phones'>>;
  syncedFieldNames: string[];
} {
  const changedFields: Partial<Pick<MacContactRecord, 'emails' | 'phones'>> =
    {};
  const syncedFieldNames: string[] = [];
  if (!hydrated) return { changedFields, syncedFieldNames };

  const currentEmails = currentAppleLabeledValues(appleContact, 'email');
  const nextEmails = mergeApple(
    currentEmails,
    hydrated.emails.map((e) => ({ value: e.address, type: e.type })),
    normalizeEmailKey
  );
  if (!labeledValuesEqual(currentEmails, nextEmails)) {
    changedFields.emails = nextEmails;
    syncedFieldNames.push('emails');
  }

  const currentPhones = currentAppleLabeledValues(appleContact, 'phone');
  const nextPhones = mergeApple(
    currentPhones,
    hydrated.phones.map((p) => ({ value: p.number, type: p.type })),
    normalizePhoneKey
  );
  if (!labeledValuesEqual(currentPhones, nextPhones)) {
    changedFields.phones = nextPhones;
    syncedFieldNames.push('phones');
  }

  return { changedFields, syncedFieldNames };
}
