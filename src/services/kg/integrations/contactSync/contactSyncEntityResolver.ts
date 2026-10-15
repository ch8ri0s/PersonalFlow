// SPDX-License-Identifier: EUPL-1.2
/**
 * Entity provisioning for host-composed contact sync (Story 54.2):
 *
 *  1. Reuse the entity of THIS source's record for the same ident (an
 *     immutable provider id). There is no natural-key matching: two
 *     different remote contacts that share a name or an email stay two
 *     contacts. Duplicate detection decides about real duplicates — the
 *     one-off sweep after a source's first sync, then the per-contact
 *     background scan for contacts created on any later run.
 *  2. Otherwise create the contact through the contact workflow
 *     (`ContactWorkflowService.createContact`), so its emails, phones and
 *     company land as `has_email` / `has_phone` / `works_at` relations — the
 *     shape the Contacts list, detail, search and Gmail matching read. This
 *     is a create-time snapshot: later remote edits to those fields only
 *     update the raw record.
 *
 * The contact data always satisfies the contact form's own field rules: each
 * email and phone is pre-checked with the form's field schemas, names are cut
 * to the form's maximum, and an over-long company or title is left out. A
 * rejected value is dropped (its field name logged, never its value), never
 * the contact. A record the form still refuses — e.g. one with no name at
 * all — fails as an item: the engine retries it, then quarantines it.
 *
 * @module services/kg/integrations/contactSync/contactSyncEntityResolver
 */

import { logger } from '../../../../utils/logger';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { RawRecord } from '../../sync/SyncConnector.types';
import type { ContactSourceRecordRepository } from '../../../../repositories/ContactSourceRecordRepository';
import type {
  ContactCreationResult,
  ContactCreationWorkflowOptions,
} from '../../workflows/contactWorkflow/ContactWorkflowFacade.types';
import {
  CONTACT_FORM_MAX_METHODS,
  CONTACT_FORM_MAX_PROFESSIONAL_LENGTH,
  CONTACT_FORM_NAME_MAX_LENGTH,
  EmailFieldSchema,
  createPhoneFieldSchema,
} from '../../schemas/ContactValidationSchemas';
import { normalizePhoneToE164 } from '../../contacts/phoneNumberUtils';
import type { ContactSyncEntityResolver } from './SourceRecordLocalStore';

/** The contact workflow's creation entry point (a lazy port in production). */
export interface ContactSyncContactCreator {
  createContact(
    options: ContactCreationWorkflowOptions
  ): Promise<ServiceResult<ContactCreationResult>>;
}

export interface ContactSyncEntityResolverDeps {
  sourceRecordRepo: Pick<ContactSourceRecordRepository, 'getBySourceRemoteId'>;
  contactCreator: ContactSyncContactCreator;
  /** The sync scope whose records may be reused (e.g. `outlook:<uid>`). */
  source: string;
  /** `source` stamped on a created contact — a contact-form source value. */
  entitySource: string;
  /**
   * True on a run of a source that has no cursor yet. Its contacts skip the
   * per-contact background duplicate scan — the one-off first-sync sweep
   * covers them; contacts created on any later run get the scan.
   */
  isFirstSyncRun: boolean;
}

export type ContactSyncContactData =
  ContactCreationWorkflowOptions['contact_data'];

/** What the resolver hands the workflow, plus what it had to leave out. */
export interface ContactSyncCreation {
  contactData: ContactSyncContactData;
  /** Field names of values the form would reject (never the values). */
  dropped: string[];
}

const EMAIL_RULE = EmailFieldSchema.shape.address;
const PHONE_RULE = createPhoneFieldSchema().shape.number;

/** Raw-record phone labels → contact phone types. */
const PHONE_TYPES = new Map<string, string>([
  ['business', 'work'],
  ['work', 'work'],
  ['home', 'home'],
  ['mobile', 'mobile'],
]);

interface MethodEntry {
  method_type: string;
  value: string;
  label?: unknown;
}

interface AcceptedValue {
  /** De-duplication key. */
  key: string;
  /** The value handed to the workflow. */
  value: string;
}

function methodEntries(payload: RawRecord, methodType: string): MethodEntry[] {
  const raw = (payload as { methods?: unknown }).methods;
  if (!Array.isArray(raw)) return [];
  return raw.filter((entry): entry is MethodEntry => {
    if (!entry || typeof entry !== 'object') return false;
    const record = entry as Record<string, unknown>;
    return (
      record.method_type === methodType &&
      typeof record.value === 'string' &&
      record.value.trim().length > 0
    );
  });
}

function textOrUndefined(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/** A name cut to the form's maximum, never splitting a surrogate pair. */
function cappedName(value: unknown): string | undefined {
  const name = textOrUndefined(value);
  if (name === undefined || name.length <= CONTACT_FORM_NAME_MAX_LENGTH) {
    return name;
  }
  let cut = name.slice(0, CONTACT_FORM_NAME_MAX_LENGTH);
  if (/[\uD800-\uDBFF]$/.test(cut)) cut = cut.slice(0, -1);
  return cut.trimEnd();
}

/** A company / title, or undefined (dropped) when the form would refuse it. */
function professionalField(
  value: unknown,
  field: string,
  dropped: string[]
): string | undefined {
  const text = textOrUndefined(value);
  if (
    text !== undefined &&
    text.length > CONTACT_FORM_MAX_PROFESSIONAL_LENGTH
  ) {
    dropped.push(field);
    return undefined;
  }
  return text;
}

/**
 * The entries `accept` takes, de-duplicated and at most the form's cap; a
 * drop is recorded for every rejected or surplus entry.
 */
function keepAccepted(
  entries: MethodEntry[],
  accept: (entry: MethodEntry) => AcceptedValue | null,
  field: string,
  dropped: string[]
): Array<{ entry: MethodEntry; value: string }> {
  const kept: Array<{ entry: MethodEntry; value: string }> = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const accepted = accept(entry);
    if (accepted && seen.has(accepted.key)) continue;
    if (!accepted || kept.length >= CONTACT_FORM_MAX_METHODS) {
      dropped.push(field);
      continue;
    }
    seen.add(accepted.key);
    kept.push({ entry, value: accepted.value });
  }
  return kept;
}

function acceptEmail(entry: MethodEntry): AcceptedValue | null {
  const parsed = EMAIL_RULE.safeParse(entry.value.trim());
  return parsed.success ? { key: parsed.data, value: parsed.data } : null;
}

function acceptPhone(entry: MethodEntry): AcceptedValue | null {
  const value = entry.value.trim();
  if (!PHONE_RULE.safeParse(value).success) return null;
  // The form only checks the number; the relation layer stores its E.164
  // form, so one number written two ways is one phone. Keyed on the same
  // normalization (system default country — the sync passes none), falling
  // back to the digits when it does not parse.
  const key =
    normalizePhoneToE164(value)?.e164 ?? value.replaceAll(/[^\d+]/g, '');
  return { key, value };
}

function phoneType(label: unknown): string {
  const type = typeof label === 'string' ? PHONE_TYPES.get(label) : undefined;
  return type ?? 'other';
}

/**
 * The contact-form data for a raw record: names, company, job title and
 * every email and phone the form accepts (the first of each is primary).
 */
export function buildContactSyncCreation(
  payload: RawRecord,
  entitySource: string
): ContactSyncCreation {
  const dropped: string[] = [];
  const emails = keepAccepted(
    methodEntries(payload, 'email'),
    acceptEmail,
    'email',
    dropped
  ).map(({ value }, index) => ({
    address: value,
    type: 'other',
    is_primary: index === 0,
  }));
  const phones = keepAccepted(
    methodEntries(payload, 'phone'),
    acceptPhone,
    'phone',
    dropped
  ).map(({ entry, value }, index) => ({
    number: value,
    type: phoneType(entry.label),
    is_primary: index === 0,
  }));

  return {
    contactData: {
      first_name: cappedName(payload.first_name),
      last_name: cappedName(payload.last_name),
      company: professionalField(payload.organization, 'company', dropped),
      job_title: professionalField(payload.job_title, 'job_title', dropped),
      emails,
      phones,
      source: entitySource,
    },
    dropped,
  };
}

async function provision(
  deps: ContactSyncEntityResolverDeps,
  ident: string,
  payload: RawRecord
): Promise<string> {
  const { contactData, dropped } = buildContactSyncCreation(
    payload,
    deps.entitySource
  );
  if (dropped.length > 0) {
    logger.warn('Contact sync left out values the contact form rejects', {
      connector: deps.entitySource,
      fields: dropped,
    });
  }

  const result = await deps.contactCreator.createContact({
    contact_data: contactData,
    // Reuse is by remote id only — never a creation-time merge.
    skip_deduplication: true,
    create_relations: true,
    background_duplicate_check: !deps.isFirstSyncRun,
    allow_partial_name: true,
  });
  const entityId = result.success ? result.data?.contact?.id : undefined;
  if (!entityId) {
    const reason = result.error ?? 'no contact returned';
    logger.warn('Contact sync could not create a contact', {
      connector: deps.entitySource,
      reason,
    });
    throw new Error(
      `Contact sync: the contact workflow refused ident '${ident}': ${reason}`
    );
  }
  return entityId;
}

export function createContactSyncEntityResolver(
  deps: ContactSyncEntityResolverDeps
): ContactSyncEntityResolver {
  return {
    async resolveEntityId(ident, payload) {
      const existing = deps.sourceRecordRepo.getBySourceRemoteId(
        deps.source,
        ident
      );
      return existing ? existing.entityId : provision(deps, ident, payload);
    },
  };
}
