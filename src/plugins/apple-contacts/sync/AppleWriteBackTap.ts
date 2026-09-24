// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * AppleWriteBackTap -- the Story 53.7 (AC1) KG-edit tap that pushes a
 * PersonalFLOW contact edit onto the Apple connector's LOCAL side so the next
 * engine run decides `COPY_LOCAL_TO_REMOTE` / `DELETE_REMOTE` from the
 * vdirsyncer decision table -- NOT a bespoke push around the engine.
 *
 * The architectural spine (Story 53.7 Dev Notes): a KG contact edit updates
 * the contact's `'apple'` source-record payload via {@link AppleLocalStore};
 * the engine then sees `local.changed` and copies/deletes on Apple. This is
 * exactly the shape Story 54.4 (Outlook write-back) reuses with
 * `connector='outlook'`.
 *
 * Invariants enforced here:
 *  - UNLINKED contacts are a NO-OP. If the entity has no live `'apple'` source
 *    record, this tap never creates one -- linking is sync/import's job
 *    (same-source dedup rule; the write path must never mint entities/records).
 *  - PER-FIELD reconciliation, never `{...incoming, ...existing}`. Only mapped
 *    scalar fields are projected onto a COPY of the last-observed Apple
 *    payload; emails/phones are UNIONED into `methods` (F1/F2 -- additive,
 *    Apple-only entries preserved); genuinely-unmanaged fields
 *    (addresses/birthday/container ids) are preserved untouched -- never a
 *    whole-card overwrite.
 *  - An edit that touches NO mapped field does NOT write (no spurious
 *    `local.changed` -> no spurious uploads).
 *  - Delete -> `AppleLocalStore.tombstone` (engine decides `DELETE_REMOTE`).
 *
 * @module plugins/apple-contacts/sync/AppleWriteBackTap
 */

import type { RawRecord } from '../../../services/kg/sync/SyncConnector.types';
import type { ContactSourceRecord } from '../../../repositories/ContactSourceRecordRepository';
import type { PluginEntityChange } from '../../core/types';
import type { Entity } from '../../../services/kg/EntityService.types';
import type {
  ContactHydrationService,
  HydratedEmail,
  HydratedPhone,
} from '../../../services/kg/contacts/ContactHydrationService';
import type { AppleChangeHistoryMethodEntry } from '../native/AppleChangeHistoryBridge.types';
import { logger } from '../../../utils/logger';
import {
  APPLE_SOURCE_CONNECTOR,
  isAppleSourceRecordTombstoned,
} from './AppleLocalStore';
// Reuse the write-side family helpers so the tap projects the SAME union
// normalization/labeling as the queue path (Story 53.7 F1/F2) -- a single
// source of truth for "known-value" matching keeps the two paths from drifting.
import {
  mapKgTypeToAppleLabel,
  normalizeEmailKey,
  normalizePhoneKey,
} from '../services/AppleContactsWriteBack';

/**
 * KG snake_case field -> Apple `RawRecord` payload key (the shape
 * `AppleSyncConnector.translateEvent` stores and `AppleLocalStore` holds).
 * Scoped to the SCALAR name/org/note surface; multi-value families
 * (emails/phones) are unioned into `methods` separately by
 * {@link projectContactMethodsUnion} (Story 53.7 F1/F2). Postal addresses have
 * no KG source today, so they are only ever preserved, never projected.
 */
export const APPLE_WRITE_BACK_FIELD_MAP: Readonly<Record<string, string>> = {
  first_name: 'first_name',
  last_name: 'last_name',
  middle_name: 'middle_name',
  company: 'organization',
  job_title: 'job_title',
  department: 'department',
  bio: 'note',
};

/** Narrow read surface the tap needs from the 52.1 raw layer. */
export interface AppleWriteBackTapSourceRecords {
  getByEntity(entityId: string): ContactSourceRecord[];
}

/** Narrow write surface the tap needs from {@link AppleLocalStore}. */
export interface AppleWriteBackTapLocalStore {
  write(input: { ident: string; payload: RawRecord }): Promise<unknown>;
  tombstone(ident: string): Promise<void>;
}

/** Structural pick of `ContactHydrationService` (never a concrete import of
 * the class) so unit tests inject a plain fake. Resolves a contact's
 * `has_email`/`has_phone` KG relations into `properties.emails`/`.phones`
 * (`HydratedEmail[]`/`HydratedPhone[]`) -- the SAME port shape the queue path
 * (`AppleContactsWriteBack.ContactHydrationPort`) consumes. */
export type AppleWriteBackTapHydration = Pick<
  ContactHydrationService,
  'hydrateContact'
>;

/** Narrow read surface the tap needs to re-check the write-back consent gate.
 * Mirrors the exact mechanism the queue path uses (`AppleContactsWriteBack`
 * `isWriteBackEnabled`, the `macContacts:*` handlers, and the auto-sync drain):
 * a per-invocation `getSetting('macContacts.writeBackEnabled')`. `ctx.settingsService`
 * satisfies it structurally, so unit tests inject a plain fake. */
export interface AppleWriteBackTapSettings {
  getSetting(key: string): Promise<{ success: boolean; data?: unknown }>;
}

export interface AppleWriteBackTapDeps {
  sourceRecordRepo: AppleWriteBackTapSourceRecords;
  localStore: AppleWriteBackTapLocalStore;
  /** Main-process consent gate. Ported from Side A's queue edit-trigger: the
   * tap re-checks `macContacts.writeBackEnabled` PER edit (never cached at
   * construction) and NO-OPs entirely when write-back is disabled -- no local
   * store write, no tombstone, no engine trigger. Fail-closed: a settings read
   * that throws is treated as disabled. `undefined` (composition root hasn't
   * wired it) is also treated as disabled -- the tap never writes without an
   * affirmative consent read. */
  settingsService?: AppleWriteBackTapSettings;
  /** Debounced, single-flight engine-run trigger shared with the watch + poll. */
  triggerSync: () => void;
  /** Story 53.7 F1: hydration port supplying a contact's `has_email`/`has_phone`
   * KG relations so the tap can UNION them into the stored Apple payload's
   * `methods` (emails/phones round-trip through the engine on the next run).
   * `null`/`undefined` (composition root hasn't wired it) OR a hydration
   * failure => the methods family is skipped ENTIRELY, never dirtied -- the
   * same safe default the queue path uses. */
  contactHydration?: AppleWriteBackTapHydration | null;
}

/** Hydrated emails/phones for one contact, or `null` when there is no source
 * to consult (port unwired or hydration failed) -- `null` means "never touch
 * the methods family". An empty (but non-null) family means the port WAS
 * consulted and genuinely found zero KG entries (which, under union
 * semantics, still never clears the Apple side). */
interface TapHydratedMethods {
  emails: HydratedEmail[];
  phones: HydratedPhone[];
}

/** Normalize a KG property value to the Apple payload's absent-sentinel (`null`)
 * vs a concrete value, so an undefined/empty KG field never reads as a content
 * change against a stored `null`. */
function normalizeFieldValue(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value === 'string') return value;
  // Only primitives stringify meaningfully; an object/array here is an
  // unmappable shape for a scalar Apple field — treat as absent rather than
  // writing '[object Object]' to the card.
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  return null;
}

/** An apple source record that actually carries a remote id, so it can be
 * written or tombstoned. `listAppleRecords` narrows to this AT THE FILTER, so
 * neither loop below needs an `as string` cast (unverifiable — a later filter
 * change would silently feed `null` to the store) nor a defensive re-check
 * that can never fire. */
type LinkedAppleRecord = ContactSourceRecord & { remoteId: string };

export class AppleWriteBackTap {
  constructor(private readonly deps: AppleWriteBackTapDeps) {}

  /** The subscriber handed to `ctx.onEntityChange`. Never throws — a tap error
   * must not disturb the KG mutation it observed. */
  readonly onEntityChange = (change: PluginEntityChange): void => {
    void this.handleChange(change).catch((error) => {
      logger.warn('AppleWriteBackTap: failed to project KG edit onto Apple', {
        entityId: change.entityId,
        operation: change.operation,
        error: error instanceof Error ? error.message : String(error),
      });
    });
  };

  async handleChange(change: PluginEntityChange): Promise<void> {
    // Consent gate (ported from Side A's queue edit-trigger): re-check
    // `macContacts.writeBackEnabled` PER edit, in the main process, before any
    // local-store write or engine trigger. Disabled -> the tap no-ops entirely,
    // exactly as the queue path refuses at `syncContactToApple`. Fail-closed.
    if (!(await this.isWriteBackEnabled())) return;

    if (change.operation === 'deleted') {
      // User delete of an Apple-linked contact. Merge/reset MUST re-home or
      // drop the apple source record first — otherwise this tombstone makes
      // the engine DELETE_REMOTE the live address-book card. The "no live
      // apple row -> no-op" guard that makes that safe lives in
      // `tombstoneIfLinked`.
      await this.tombstoneIfLinked(change.entityId);
      return;
    }

    await this.projectOrRevive(change);
  }

  /** Soft-delete write-back: tombstone every live apple row so the engine can
   * decide `DELETE_REMOTE` for each card. Merge re-homes every loser's apple
   * ident onto the survivor, so a single `.find()` would leave the other
   * cards live and the next engine run would keep (or later recreate) them.
   * A contact with no live row (unlinked, or already tombstoned) is a no-op
   * — never fabricate a record. */
  private async tombstoneIfLinked(entityId: string): Promise<void> {
    const records = this.listAppleRecords(entityId, {
      includeTombstoned: false,
    });
    if (records.length === 0) return;

    // Each ident is isolated: a store rejection on one must NOT abort the
    // rest, or a delete leaves some cards tombstoned and others live — the
    // exact split-state this method exists to prevent, just reached through
    // the error path. Idents that DID land still need the engine run.
    const failed: string[] = [];
    let tombstonedAny = false;
    for (const record of records) {
      try {
        await this.deps.localStore.tombstone(record.remoteId);
        tombstonedAny = true;
      } catch (error) {
        failed.push(record.remoteId);
        logger.error(
          'AppleWriteBackTap: tombstone failed — apple ident left live',
          {
            entityId,
            ident: record.remoteId,
            error: error instanceof Error ? error.message : String(error),
          }
        );
      }
    }
    if (tombstonedAny) this.deps.triggerSync();
    if (failed.length > 0) {
      throw new Error(
        `AppleWriteBackTap: ${failed.length} of ${records.length} apple ident(s) not tombstoned: ${failed.join(', ')}`
      );
    }
  }

  /** created/updated: project mapped fields onto every stored Apple payload.
   * Delete-undo must revive every tombstone — after a two-Apple-contact
   * merge the survivor owns multiple idents, and leaving one tombstoned
   * lets the engine `DELETE_REMOTE` that macOS card even though the user
   * undid the delete. */
  private async projectOrRevive(change: PluginEntityChange): Promise<void> {
    const records = this.listAppleRecords(change.entityId, {
      includeTombstoned: true,
    });
    if (records.length === 0) return; // unlinked contact — never fabricate

    const hydrated = change.entity?.properties
      ? await this.fetchHydratedMethods(change.entity)
      : null;

    // Same isolation as the tombstone loop: one rejecting ident must not
    // strand the revives that already landed without an engine trigger, nor
    // skip the idents behind it (a leftover tombstone = a pending
    // DELETE_REMOTE on a card the user just restored).
    const failed: string[] = [];
    let wrote = false;
    for (const record of records) {
      try {
        if (await this.writeProjectedOrRevived(change, record, hydrated)) {
          wrote = true;
        }
      } catch (error) {
        failed.push(record.remoteId);
        logger.error(
          'AppleWriteBackTap: write failed — apple ident not projected/revived',
          {
            entityId: change.entityId,
            ident: record.remoteId,
            error: error instanceof Error ? error.message : String(error),
          }
        );
      }
    }
    if (wrote) this.deps.triggerSync();
    if (failed.length > 0) {
      throw new Error(
        `AppleWriteBackTap: ${failed.length} of ${records.length} apple ident(s) not written: ${failed.join(', ')}`
      );
    }
  }

  /** Project or revive a single apple ident. Returns true when a local-store
   * write happened so the caller can trigger the engine once for the batch. */
  private async writeProjectedOrRevived(
    change: PluginEntityChange,
    record: LinkedAppleRecord,
    hydrated: TapHydratedMethods | null
  ): Promise<boolean> {
    const remoteId = record.remoteId;
    const tombstoned = isAppleSourceRecordTombstoned(record);
    const props = change.entity?.properties;

    // F3(b): a null/absent stored payload must NOT be projected onto -- doing
    // so builds a near-empty base that would later upload a card MISSING its
    // methods (and every other unmanaged field). Skip + debug-log; the
    // engine's own resync populates the source record first, and a later edit
    // then has a real base to reconcile against.
    const existing = record.payload;
    if (!existing || typeof existing !== 'object') {
      logger.debug(
        'AppleWriteBackTap: skipping edit — no stored Apple payload to project onto',
        { entityId: change.entityId, ident: remoteId }
      );
      return false;
    }
    const existingPayload = existing as RawRecord;
    const lastKnown: RawRecord = {
      ...existingPayload,
      ident: remoteId,
    };

    if (!props) {
      if (!tombstoned) return false;
      await this.deps.localStore.write({
        ident: remoteId,
        payload: lastKnown,
      });
      return true;
    }

    const scalarProjected = projectMappedFields(
      existingPayload,
      remoteId,
      props
    );
    const base: RawRecord = scalarProjected ?? lastKnown;
    const methodsChanged = projectContactMethodsUnion(base, hydrated);

    // A tombstone must be written even when no mapped field changed — that
    // write is what clears `provenance.deleted` so the engine's local list
    // includes the ident again.
    if (!tombstoned && !scalarProjected && !methodsChanged) return false;

    await this.deps.localStore.write({
      ident: remoteId,
      payload: base,
    });
    return true;
  }

  /** Resolve a contact's KG emails/phones via the hydration port, or `null`
   * when the port is unwired OR hydration reports failure -- either way the
   * caller leaves the methods family untouched (F1). */
  private async fetchHydratedMethods(
    entity: Entity | undefined
  ): Promise<TapHydratedMethods | null> {
    const port = this.deps.contactHydration;
    if (!port || !entity) return null;
    const result = await port.hydrateContact(entity);
    if (!result?.success || !result.data) return null;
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

  /** Main-process consent re-check for the tap. Mirrors the queue path's
   * `AppleContactsWriteBack.isWriteBackEnabled` mechanism exactly: a
   * per-invocation `getSetting('macContacts.writeBackEnabled')`, true only when
   * the read succeeds AND the stored value is `true`. Fail-closed: a missing
   * port or a settings read that throws both resolve to `false`, so the tap
   * never projects an edit onto Apple without an affirmative consent read. */
  private async isWriteBackEnabled(): Promise<boolean> {
    const settings = this.deps.settingsService;
    if (!settings) return false;
    try {
      const result = await settings.getSetting('macContacts.writeBackEnabled');
      return result.success === true && result.data === true;
    } catch {
      return false;
    }
  }

  /** Every apple ident on this entity. Delete uses live rows only; restore
   * and edit must also see tombstones so a multi-ident survivor cannot leave
   * a leftover `DELETE_REMOTE` pending after undo. Rows without a remote id
   * are dropped — they cannot be written or tombstoned. */
  private listAppleRecords(
    entityId: string,
    options: { includeTombstoned: boolean }
  ): LinkedAppleRecord[] {
    const appleRows = this.deps.sourceRecordRepo
      .getByEntity(entityId)
      .filter(
        (r): r is LinkedAppleRecord =>
          r.connector === APPLE_SOURCE_CONNECTOR && Boolean(r.remoteId)
      );
    if (options.includeTombstoned) return appleRows;
    return appleRows.filter((r) => !isAppleSourceRecordTombstoned(r));
  }
}

/**
 * ADDITIVE UNION (Story 53.7 F1/F2) of the KG-hydrated emails/phones into the
 * stored Apple payload's READ-shape `methods` array. Mutates `base.methods`
 * in place and returns whether anything was appended.
 *
 * Same rules as `AppleContactsWriteBack.mergeApple`, applied to the
 * `{method_type, subtype, value}` READ shape rather than the `{label, value}`
 * WRITE shape:
 *  - EVERY existing method entry is preserved byte-for-byte (including two
 *    same-normalized-value entries under different labels, and every non
 *    email/phone family: address/social/meeting).
 *  - Only KG entries whose normalized value is not already present in the
 *    SAME family on the Apple side are appended (label via
 *    `mapKgTypeToAppleLabel`).
 *  - `hydrated === null` (port unwired / hydration failed) OR empty KG
 *    families => no append, `base.methods` untouched (family never cleared).
 * Deletion propagation KG->Apple is intentionally OUT of scope.
 */
export function projectContactMethodsUnion(
  base: RawRecord,
  hydrated: TapHydratedMethods | null
): boolean {
  if (!hydrated) return false; // no source consulted — never touch methods

  const existingMethods: AppleChangeHistoryMethodEntry[] = Array.isArray(
    base.methods
  )
    ? (base.methods as AppleChangeHistoryMethodEntry[])
    : [];

  const emailAdditions = familyAdditions(
    existingMethods,
    'email',
    hydrated.emails.map((e) => ({
      value: e.address,
      type: e.type,
      is_primary: e.is_primary,
    })),
    normalizeEmailKey
  );
  const phoneAdditions = familyAdditions(
    existingMethods,
    'phone',
    hydrated.phones.map((p) => ({
      value: p.number,
      type: p.type,
      is_primary: p.is_primary,
    })),
    normalizePhoneKey
  );

  if (emailAdditions.length === 0 && phoneAdditions.length === 0) return false;
  base.methods = [...existingMethods, ...emailAdditions, ...phoneAdditions];
  return true;
}

/** Compute the KG entries for one method family that are NOT already present
 * on the Apple side (matched by normalized value), as new READ-shape method
 * entries. De-dupes within the KG additions themselves too. */
function familyAdditions(
  existingMethods: AppleChangeHistoryMethodEntry[],
  methodType: 'email' | 'phone',
  kgEntries: Array<{ value: string; type: string; is_primary?: boolean }>,
  normalizeKey: (value: string) => string
): AppleChangeHistoryMethodEntry[] {
  const presentKeys = new Set(
    existingMethods
      .filter((m) => m.method_type === methodType)
      .map((m) => normalizeKey(m.value))
  );
  const additions: AppleChangeHistoryMethodEntry[] = [];
  for (const { value, type, is_primary } of kgEntries) {
    const key = normalizeKey(value);
    if (presentKeys.has(key)) continue; // already on the Apple side
    presentKeys.add(key); // de-dupe within the KG additions themselves
    additions.push({
      method_type: methodType,
      subtype: mapKgTypeToAppleLabel(type),
      value,
      is_primary: is_primary ?? false,
    });
  }
  return additions;
}

/**
 * Per-field project the mapped KG golden values onto the last-observed Apple
 * payload. Returns the new payload when at least one mapped field changed, or
 * `null` when nothing mapped changed (caller skips the write). The base is a
 * shallow copy of the existing payload so unmanaged fields
 * (methods/addresses/container ids) survive untouched — never a whole-card
 * overwrite, never `{...incoming, ...existing}` of two contact sources.
 */
export function projectMappedFields(
  existing: RawRecord | null,
  ident: string,
  props: Record<string, unknown>
): RawRecord | null {
  // Base is a shallow copy of the existing payload with the identity key
  // pinned to the source record's remote id — unmanaged fields survive.
  // (Spreading null/undefined is a safe no-op.)
  const base: RawRecord = { ...existing, ident };

  let dirty = false;
  for (const [kgField, appleKey] of Object.entries(
    APPLE_WRITE_BACK_FIELD_MAP
  )) {
    if (!Object.hasOwn(props, kgField)) continue; // field not part of this edit
    // F3(a): normalize BOTH sides through the SAME function so a stored `''`
    // and an incoming `null`/`undefined`/`''` all collapse to the same
    // sentinel -- an unchanged-but-empty field never dirties the payload
    // (which would otherwise churn the content hash and fire a spurious
    // upload). The old code normalized only the incoming side.
    const next = normalizeFieldValue(props[kgField]);
    const current = normalizeFieldValue(base[appleKey]);
    if (current !== next) {
      base[appleKey] = next;
      dirty = true;
    }
  }

  return dirty ? base : null;
}
