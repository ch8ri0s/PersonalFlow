// SPDX-License-Identifier: EUPL-1.2
// `natural` is CJS: a NAMED import works under bundlers/vitest (cjs-module-lexer)
// but throws SyntaxError under plain Node ESM — which is exactly how the
// chrome-extension e2e project loads this file (via register-electron-stub).
// Default-import + destructure works under both loaders (same fix shape as
// FellegiSunterMatcher.ts).
import natural from 'natural';

const { DoubleMetaphone } = natural;
import {
  EmailNormalizer,
  PhoneNormalizer,
  NameNormalizer,
} from '../../../../../shared/matching/normalize';
import { normalizeCompanyName } from '../../../../../utils/normalizationUtils';
import { normalizeLinkedInUrl } from '../../../../../utils/contactHelpers';
import { normalizeLinkedInUrlOrNull } from '../../../../../shared/linkedin/normalizeUrl';
import type { BlockingKeyRepository } from '../../../../../repositories/BlockingKeyRepository';
import type { ContactRelationRepository } from '../../../../../repositories/ContactRelationRepository';
import type { ContactSourceRecordRepository } from '../../../../../repositories/ContactSourceRecordRepository';
import type { ContactBlockingKeys } from '../../../../../types/contact-blocking-key';
import {
  extractAllEmails,
  extractAllPhones,
  extractContactFields,
  extractEmail,
  extractPhone,
  extractPrimaryOrOnlyEmail,
  extractPrimaryOrOnlyPhone,
  parseContactProperties,
  type BlockingKeyComputeInput,
} from './contactKeyFields';

export interface BlockingKeyServiceDeps {
  repo: BlockingKeyRepository;
  /**
   * DW-282: reads the contact's current `has_email` / `has_phone` Email and
   * Phone entities. Optional — without it, `recomputeForEntity` reads only
   * the stored properties (and source records, when wired).
   */
  contactRelationRepo?: Pick<
    ContactRelationRepository,
    'findHydrationRowsForContacts'
  >;
  /**
   * DW-282: reads the contact's raw source records (e.g. Apple engine
   * contacts keep their emails/phones only there). DW-339: only records no
   * sync engine tombstoned. Optional.
   */
  sourceRecordRepo?: Pick<
    ContactSourceRecordRepository,
    'getLiveByEntity' | 'getLiveByEntities'
  >;
}

/** One email/phone list element in the shape `contactKeyFields` reads. */
interface KeyListElement {
  value: string;
  is_primary: boolean;
  /** The relation's creation time (oldest primary wins, DW-298). */
  created_at?: string;
}

/**
 * A contact's email/phone list elements read from one stored source.
 * DW-346: source records also yield company / LinkedIn candidates, one per
 * record that carries a usable value, in record order (oldest first).
 */
interface KeyElements {
  emails: unknown[];
  phones: unknown[];
  companies: string[];
  linkedinUrls: string[];
}

/** Most contact ids bound in one hydration `IN (...)` list. */
const BATCH_CHUNK_SIZE = 500;

const noElements = (): KeyElements => ({
  emails: [],
  phones: [],
  companies: [],
  linkedinUrls: [],
});

const keyElement = (
  value: string,
  isPrimary: boolean,
  createdAt: string | null | undefined
): KeyListElement => ({
  value,
  is_primary: isPrimary,
  ...(createdAt ? { created_at: createdAt } : {}),
});

function stringOf(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined;
}

/**
 * Email/phone list elements from a raw source-record payload. Payloads come
 * in two shapes: the contact-form / creation shape (`email`/`emails[]`,
 * `phone`/`phones[]`, written by the facade create tap) and the engine
 * `methods[]` shape (`{ method_type, value, is_primary? }`, Apple/Outlook).
 */
function sourcePayloadElements(
  payload: unknown,
  methodType: 'email' | 'phone'
): unknown[] {
  if (!payload || typeof payload !== 'object') return [];
  const record = payload as Record<string, unknown>;
  const elements: unknown[] = [];
  const singular = record[methodType];
  if (typeof singular === 'string') elements.push(singular);
  const plural = record[`${methodType}s`];
  if (Array.isArray(plural)) elements.push(...plural);
  const methods = record.methods;
  if (Array.isArray(methods)) {
    for (const method of methods) {
      if (
        method &&
        typeof method === 'object' &&
        (method as { method_type?: unknown }).method_type === methodType
      ) {
        elements.push(method);
      }
    }
  }
  return elements;
}

/** A company value that yields a non-empty company key. */
function usableCompany(value: unknown): string | undefined {
  const company = stringOf(value);
  return company && normalizeCompanyName(company) ? company : undefined;
}

/**
 * DW-346: the company of a raw source-record payload — `company` (creation
 * shape), else `organization` (Apple engine shape).
 */
function sourcePayloadCompany(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const record = payload as Record<string, unknown>;
  return usableCompany(record.company) ?? usableCompany(record.organization);
}

/** A value that normalises as a LinkedIn PROFILE url (not a company page). */
function linkedInProfileUrl(value: unknown): string | undefined {
  const url = stringOf(value);
  return url && normalizeLinkedInUrlOrNull(url) ? url : undefined;
}

/**
 * DW-346: the LinkedIn URL of a raw source-record payload — `linkedin_url`
 * (creation shape), else the first Apple `methods[]` entry of type `social`.
 * Either one counts only as a LinkedIn PROFILE url (a Twitter url, a company
 * page or `n/a` is skipped).
 */
function sourcePayloadLinkedInUrl(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const record = payload as Record<string, unknown>;
  const direct = linkedInProfileUrl(record.linkedin_url);
  if (direct) return direct;
  if (!Array.isArray(record.methods)) return undefined;
  for (const method of record.methods) {
    if (!method || typeof method !== 'object') continue;
    const { method_type: methodType, value } = method as {
      method_type?: unknown;
      value?: unknown;
    };
    const url = methodType === 'social' ? linkedInProfileUrl(value) : undefined;
    if (url) return url;
  }
  return undefined;
}

/** Push one source record's payload into a contact's key elements. */
function pushSourcePayload(elements: KeyElements, payload: unknown): void {
  elements.emails.push(...sourcePayloadElements(payload, 'email'));
  elements.phones.push(...sourcePayloadElements(payload, 'phone'));
  const company = sourcePayloadCompany(payload);
  if (company) elements.companies.push(company);
  const linkedinUrl = sourcePayloadLinkedInUrl(payload);
  if (linkedinUrl) elements.linkedinUrls.push(linkedinUrl);
}

/**
 * Story 52.3 (Phase B): computes cheap, indexed blocking keys for candidate
 * generation. Each key is a per-field normalization reusing the existing
 * match-side normalizers — this service does NOT reimplement any
 * normalization logic, it only combines their outputs into the
 * `contact_blocking_keys` row shape and persists it via the repository.
 */
export class BlockingKeyService {
  private readonly repo: BlockingKeyRepository;
  private readonly contactRelationRepo?: NonNullable<
    BlockingKeyServiceDeps['contactRelationRepo']
  >;
  private readonly sourceRecordRepo?: NonNullable<
    BlockingKeyServiceDeps['sourceRecordRepo']
  >;
  private readonly emailNormalizer = new EmailNormalizer();
  private readonly phoneNormalizer = new PhoneNormalizer();
  private readonly nameNormalizer = new NameNormalizer();
  private readonly doubleMetaphone = new DoubleMetaphone();

  constructor(deps: BlockingKeyServiceDeps) {
    this.repo = deps.repo;
    this.contactRelationRepo = deps.contactRelationRepo;
    this.sourceRecordRepo = deps.sourceRecordRepo;
  }

  /**
   * Email/phone accept both the singular (`email`/`phone`) and the plural
   * (`emails[]`/`phones[]`) creation shapes — the singular wins when it is
   * usable, else the primary-flagged list element, else the first usable
   * one (see `contactKeyFields`). DW-340: `emailNorms` / `phoneE164s` hold
   * every email/phone of the input (singular and list), normalised and
   * deduplicated — they become the contact's child keys.
   */
  computeKeys(input: BlockingKeyComputeInput): ContactBlockingKeys {
    return {
      emailNorm: this.computeEmailKey(extractEmail(input)),
      phoneE164: this.computePhoneKey(extractPhone(input)),
      nameDm: this.computeNameKey(input),
      companyDomain: this.computeCompanyKey(input.company),
      linkedinUrlNorm: this.computeLinkedinKey(input.linkedin_url),
      emailNorms: this.normalizeAll(extractAllEmails(input), (v) =>
        this.computeEmailKey(v)
      ),
      phoneE164s: this.normalizeAll(extractAllPhones(input), (v) =>
        this.computePhoneKey(v)
      ),
    };
  }

  upsertForEntity(entityId: string, input: BlockingKeyComputeInput): void {
    const keys = this.computeKeys(input);
    this.repo.upsert(entityId, keys);
  }

  /**
   * DW-282 / DW-298: the key input for a contact's STORED state. The single
   * email (and, the same way, phone) a key row holds is, in order:
   *  1. the primary-flagged current `has_email` Email entity;
   *  2. else the contact's only Email entity;
   *  3. else the email in its properties;
   *  4. else the email of a live (not tombstoned) raw source record;
   *  5. else the first of several unflagged Email entities.
   * An `update_emails` edit rewrites the entities, not the properties, so
   * the entities must win. DW-340: `emails` / `phones` list every email and
   * phone of all three sources, so each one becomes a child key. DW-346:
   * `company` / `linkedin_url` come from the properties when they carry a
   * usable value (a company with a non-empty key, a LinkedIn PROFILE url),
   * else from the oldest live source record that does, else the raw
   * property as before. `null`
   * when the contact is missing, soft-deleted or not a Contact.
   */
  loadStoredFields(contactId: string): BlockingKeyComputeInput | null {
    const row = this.repo.findCurrentContactProperties(contactId);
    if (!row) return null;
    return this.resolveStoredFields(
      row.properties,
      this.relatedElements([contactId]).get(contactId) ?? noElements(),
      this.sourceRecordElements(contactId)
    );
  }

  /**
   * DW-300: {@link loadStoredFields} for many contacts with batched reads —
   * one properties query, one Email/Phone relation query and one
   * source-record query per chunk of ids, instead of three per contact. The
   * map holds an entry only for ids that are current Contacts.
   */
  loadStoredFieldsBatch(
    contactIds: readonly string[]
  ): Map<string, BlockingKeyComputeInput> {
    const fields = new Map<string, BlockingKeyComputeInput>();
    const properties = this.repo.findCurrentContactPropertiesBatch([
      ...new Set(contactIds),
    ]);
    if (properties.size === 0) return fields;
    const ids = [...properties.keys()];
    const related = this.relatedElements(ids);
    const sources = this.sourceRecordElementsBatch(ids);
    for (const id of ids) {
      fields.set(
        id,
        this.resolveStoredFields(
          properties.get(id) ?? null,
          related.get(id) ?? noElements(),
          sources.get(id) ?? noElements()
        )
      );
    }
    return fields;
  }

  /**
   * DW-282: recompute and persist the contact's keys from its stored state
   * (see {@link loadStoredFields}) instead of from an incoming payload, so an
   * edit that adds/changes an email or phone — through properties or through
   * Email/Phone entities — and an auto-merge survivor both end up keyed on
   * what is actually stored. Replace-not-merge upsert. Returns false (and
   * writes nothing) for a missing or non-current contact.
   */
  recomputeForEntity(contactId: string): boolean {
    const fields = this.loadStoredFields(contactId);
    if (!fields) return false;
    this.upsertForEntity(contactId, fields);
    return true;
  }

  /**
   * DW-345: {@link recomputeForEntity} for many contacts — one batched
   * stored-state read ({@link loadStoredFieldsBatch}) and one repository
   * transaction that writes every current Contact's parent and child key
   * rows and removes the key rows of the ids that are no longer current
   * Contacts (as `rekeyContacts` does per id). Each written row equals what
   * `recomputeForEntity` writes for that contact. All-or-nothing: a throw
   * leaves nothing written (the transaction rolled back), so the caller can
   * fall back to the per-contact path.
   */
  recomputeForEntities(contactIds: readonly string[]): {
    rekeyed: string[];
    removed: string[];
  } {
    const ids = [...new Set(contactIds)];
    if (ids.length === 0) return { rekeyed: [], removed: [] };
    const fields = this.loadStoredFieldsBatch(ids);
    const entries: Array<{ entityId: string; keys: ContactBlockingKeys }> = [];
    const removed: string[] = [];
    for (const id of ids) {
      const input = fields.get(id);
      if (input) entries.push({ entityId: id, keys: this.computeKeys(input) });
      else removed.push(id);
    }
    this.repo.upsertMany(entries, removed);
    return { rekeyed: entries.map((entry) => entry.entityId), removed };
  }

  /**
   * DW-301: drop the contact's key row so it stops surfacing as a dedup
   * candidate (e.g. a merged-away, soft-deleted loser — the candidate query
   * has no `is_current` filter, and stale rows would count against the
   * sweep's per-contact fan-out cap before `processPair` skips them).
   */
  removeForEntity(contactId: string): void {
    this.repo.deleteByEntity(contactId);
  }

  /**
   * DW-299: drop the key rows of entities that are no longer current
   * Contacts. Returns how many contacts' rows were removed.
   */
  purgeNonCurrentContactKeys(): number {
    return this.repo.purgeNonCurrentContactKeys();
  }

  /**
   * DW-299: one page of current Contact ids after `afterId` (id order), for
   * a caller that re-keys the whole base in chunks.
   */
  listCurrentContactIds(afterId: string, limit: number): string[] {
    return this.repo.findCurrentContactIdsAfter(afterId, limit);
  }

  getCandidates(entityId: string, input: BlockingKeyComputeInput): string[] {
    const keys = this.computeKeys(input);
    return this.repo.getCandidates(entityId, keys);
  }

  /** The precedence rule of {@link loadStoredFields} over read state. */
  private resolveStoredFields(
    properties: string | null,
    related: KeyElements,
    sources: KeyElements
  ): BlockingKeyComputeInput {
    const props = parseContactProperties(properties);
    const fields = extractContactFields(props);
    fields.emails = [
      ...extractAllEmails(props),
      ...extractAllEmails({ emails: related.emails }),
      ...extractAllEmails({ emails: sources.emails }),
    ];
    fields.phones = [
      ...extractAllPhones(props),
      ...extractAllPhones({ phones: related.phones }),
      ...extractAllPhones({ phones: sources.phones }),
    ];
    fields.email =
      extractPrimaryOrOnlyEmail(related.emails) ??
      fields.email ??
      extractEmail({ emails: sources.emails }) ??
      extractEmail({ emails: related.emails });
    fields.phone =
      extractPrimaryOrOnlyPhone(related.phones) ??
      fields.phone ??
      extractPhone({ phones: sources.phones }) ??
      extractPhone({ phones: related.phones });
    // An unusable properties value is kept only when no source has one.
    fields.company =
      usableCompany(fields.company) ?? sources.companies[0] ?? fields.company;
    fields.linkedin_url =
      linkedInProfileUrl(fields.linkedin_url) ??
      sources.linkedinUrls[0] ??
      fields.linkedin_url;
    return fields;
  }

  /** Each contact's current Email/Phone entity values, by contact id. */
  private relatedElements(
    contactIds: readonly string[]
  ): Map<string, KeyElements> {
    const byContact = new Map<string, KeyElements>();
    if (!this.contactRelationRepo) return byContact;
    for (let i = 0; i < contactIds.length; i += BATCH_CHUNK_SIZE) {
      const rows = this.contactRelationRepo.findHydrationRowsForContacts(
        contactIds.slice(i, i + BATCH_CHUNK_SIZE),
        ['has_email', 'has_phone']
      );
      for (const row of rows) {
        const elements = byContact.get(row.contact_id) ?? noElements();
        byContact.set(row.contact_id, elements);
        this.pushRelatedElement(elements, row);
      }
    }
    return byContact;
  }

  private pushRelatedElement(
    elements: KeyElements,
    row: {
      relation_type: string;
      relation_properties: string | null;
      entity_name: string | null;
      entity_properties: string | null;
      relation_created_at?: string | null;
    }
  ): void {
    const entityProps = parseContactProperties(row.entity_properties);
    const relationProps = parseContactProperties(row.relation_properties);
    const isPrimary = Boolean(relationProps.is_primary);
    if (row.relation_type === 'has_email') {
      const value = stringOf(entityProps.address) ?? stringOf(row.entity_name);
      if (value) {
        elements.emails.push(
          keyElement(value, isPrimary, row.relation_created_at)
        );
      }
    } else if (row.relation_type === 'has_phone') {
      const value = stringOf(entityProps.number) ?? stringOf(row.entity_name);
      if (value) {
        elements.phones.push(
          keyElement(value, isPrimary, row.relation_created_at)
        );
      }
    }
  }

  private sourceRecordElements(contactId: string): KeyElements {
    const elements = noElements();
    if (!this.sourceRecordRepo) return elements;
    for (const record of this.sourceRecordRepo.getLiveByEntity(contactId)) {
      pushSourcePayload(elements, record.payload);
    }
    return elements;
  }

  private sourceRecordElementsBatch(
    contactIds: readonly string[]
  ): Map<string, KeyElements> {
    const byContact = new Map<string, KeyElements>();
    if (!this.sourceRecordRepo) return byContact;
    for (const record of this.sourceRecordRepo.getLiveByEntities(contactIds)) {
      const elements = byContact.get(record.entityId) ?? noElements();
      byContact.set(record.entityId, elements);
      pushSourcePayload(elements, record.payload);
    }
    return byContact;
  }

  private normalizeAll(
    values: readonly string[],
    normalize: (value: string) => string | null
  ): string[] {
    const keys = new Set<string>();
    for (const value of values) {
      const key = normalize(value);
      if (key) keys.add(key);
    }
    return [...keys];
  }

  private computeEmailKey(email?: string): string | null {
    if (!email) return null;
    const normalized = this.emailNormalizer.normalize(email);
    return normalized || null;
  }

  private computePhoneKey(phone?: string): string | null {
    if (!phone) return null;
    const normalized = this.phoneNormalizer.normalize(phone);
    return normalized || null;
  }

  private computeNameKey(input: BlockingKeyComputeInput): string | null {
    // Truthy (not `??`) fallback: an empty-string `name` must still fall back
    // to first/last, otherwise a record with `name: ''` and populated
    // first/last yields a null key and drops out of name-based candidate
    // generation. Matches FellegiSunterMatcher.fullNameOf. (Story 52.3 review)
    const fullName =
      input.name || `${input.first_name ?? ''} ${input.last_name ?? ''}`;
    const normalizedName = this.nameNormalizer.normalize(fullName);
    if (!normalizedName) return null;

    const [primary] = this.doubleMetaphone.process(normalizedName);
    return primary || null;
  }

  private computeCompanyKey(company?: string): string | null {
    if (!company) return null;
    const normalized = normalizeCompanyName(company);
    return normalized || null;
  }

  private computeLinkedinKey(linkedinUrl?: string): string | null {
    if (!linkedinUrl) return null;
    const normalized = normalizeLinkedInUrl(linkedinUrl);
    return normalized || null;
  }
}
