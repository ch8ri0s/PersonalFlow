// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 90.1 — import one or more vCard files through the bulk-import engine.
 *
 * Pipeline: decode base64 → drop byte-identical files (sha-256) → parse →
 * map → collapse entries that share an email, an E.164 phone or a UID →
 * `BulkImportService.bulkImport` (existing-contact dedup at the auto-merge
 * threshold) → report.
 *
 * Reusable outside the IPC handler (Epic 93's onboarding import dialog): the
 * caller hands in the bulk-import service. `kg:change` comes from the entity
 * facade after each batch commit (AD-28); nothing is broadcast here.
 * Throws when the engine fails; the handler turns that into a ServiceResult.
 */

import { createHash } from 'node:crypto';
import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';
import type { BulkImportItem, BulkImportOptions } from '../helpers/types';
import type { BulkImportResult } from '../bulkImport/BulkImportTypes';
import { DEFAULT_DEDUP_CONFIG } from '../deduplication/config';
import { normalizePhoneToE164 } from '../../contacts/phoneNumberUtils';
import { parseVCardBytes, VCardFileRejectedError } from './vcardParser';
import {
  definedOnly,
  mapVCard,
  toContactData,
  type VCardContactDraft,
} from './vcardToContact';

export type VCardDuplicateHandling = 'skip' | 'update' | 'create_anyway';

export interface VCardImportFile {
  name: string;
  content_base64: string;
}

export interface VCardImportOptions {
  files: VCardImportFile[];
  duplicate_handling: VCardDuplicateHandling;
  user_id?: string;
}

/** `rejected`: past the reader's line caps; nothing of it was imported. */
export type VCardFileStatus = 'read' | 'no_contacts' | 'duplicate' | 'rejected';

export interface VCardFileReport {
  /** Position of the file in the request (stable id for the report). */
  index: number;
  name: string;
  status: VCardFileStatus;
  /** Importable entries read from this file (before collapsing). */
  contact_count: number;
}

export type VCardNotImportedReason =
  'unreadable' | 'group' | 'no_name' | 'failed';

export interface VCardNotImportedEntry {
  /** `VCardFileReport.index` of the entry's file. */
  file_index: number;
  file: string;
  /** 1-based position of the entry in its file. */
  position: number;
  /** The entry's name when one could be read; the UI falls back to position. */
  name: string | null;
  reason: VCardNotImportedReason;
}

export interface VCardImportReport {
  added: number;
  /** Merged into an existing contact, plus entries collapsed in memory. */
  merged: number;
  skipped: number;
  files: VCardFileReport[];
  not_imported: VCardNotImportedEntry[];
}

/** The slice of BulkImportService this pipeline uses. */
export interface VCardBulkImporter {
  bulkImport(
    options: BulkImportOptions
  ): Promise<ServiceResult<BulkImportResult>>;
}

interface Entry {
  file_index: number;
  file: string;
  position: number;
  draft: VCardContactDraft;
}

/** The collapsed contact plus every entry folded into it. */
interface Group {
  draft: VCardContactDraft;
  entries: Entry[];
}

const VCARD_SOURCE = 'vcard_import';

export async function importVCardFiles(
  bulkImportService: VCardBulkImporter,
  options: VCardImportOptions
): Promise<VCardImportReport> {
  const files: VCardFileReport[] = [];
  const not_imported: VCardNotImportedEntry[] = [];
  const entries: Entry[] = [];
  const seenHashes = new Set<string>();

  options.files.forEach((file, index) => {
    const bytes = Buffer.from(file.content_base64, 'base64');
    const hash = createHash('sha256').update(bytes).digest('hex');
    if (seenHashes.has(hash)) {
      files.push({
        index,
        name: file.name,
        status: 'duplicate',
        contact_count: 0,
      });
      return;
    }
    seenHashes.add(hash);
    files.push(
      readFile({ index, name: file.name }, bytes, entries, not_imported)
    );
  });

  const groups = collapseEntries(entries);
  const collapsed = entries.length - groups.length;
  const report: VCardImportReport = {
    added: 0,
    merged: collapsed,
    skipped: 0,
    files,
    not_imported,
  };
  if (groups.length === 0) return report;

  const items: BulkImportItem[] = groups.map((group) => ({
    entity_type: 'Contact',
    data: { ...toContactData(group.draft) },
    source: VCARD_SOURCE,
  }));

  const result = await bulkImportService.bulkImport({
    items,
    batch_size: 100,
    auto_deduplicate: options.duplicate_handling !== 'create_anyway',
    duplicate_handling: options.duplicate_handling,
    duplicate_threshold: DEFAULT_DEDUP_CONFIG.thresholds.autoMerge,
    create_relations: true,
    user_id: options.user_id,
    source: VCARD_SOURCE,
  });
  if (!result.success || !result.data) {
    throw new Error(result.error || 'vCard import failed');
  }

  const engine = result.data;
  report.added = engine.created.length;
  report.merged += engine.merged.length;
  report.skipped = engine.skipped.length;
  for (const error of engine.errors) {
    // Every entry folded into the failed contact is named.
    for (const entry of groups[error.index]?.entries ?? []) {
      not_imported.push({
        file_index: entry.file_index,
        file: entry.file,
        position: entry.position,
        name: entry.draft.display_name || null,
        reason: 'failed',
      });
    }
  }
  return report;
}

/** Parse and map one file; push its entries and failures. */
function readFile(
  file: { index: number; name: string },
  bytes: Uint8Array,
  entries: Entry[],
  not_imported: VCardNotImportedEntry[]
): VCardFileReport {
  const { index, name } = file;
  let parsed: ReturnType<typeof parseVCardBytes>;
  try {
    parsed = parseVCardBytes(bytes);
  } catch (error) {
    if (!(error instanceof VCardFileRejectedError)) throw error;
    return { index, name, status: 'rejected', contact_count: 0 };
  }
  const where = { file_index: index, file: name };
  for (const broken of parsed.unreadable) {
    not_imported.push({
      ...where,
      position: broken.position,
      name: broken.name ?? null,
      reason: 'unreadable',
    });
  }
  let contact_count = 0;
  for (const card of parsed.cards) {
    const mapped = mapVCard(card);
    if (mapped.kind === 'contact') {
      entries.push({ ...where, position: card.position, draft: mapped.draft });
      contact_count++;
    } else {
      not_imported.push({
        ...where,
        position: card.position,
        name: mapped.name || null,
        reason: mapped.kind,
      });
    }
  }
  const empty = parsed.cards.length === 0 && parsed.unreadable.length === 0;
  return { index, name, status: empty ? 'no_contacts' : 'read', contact_count };
}

// --- in-memory collapse ---------------------------------------------------

/**
 * Extension marker at the end of an already whitespace-collapsed, trimmed
 * number. No leading `\s*`, so it cannot backtrack over a whitespace run.
 */
const PHONE_EXTENSION = /(?:;?ext[.=]?|x|#) ?(\d+)$/i;
/** Longer "numbers" are not phone numbers; skip them for collapsing. */
const MAX_PHONE_KEY_INPUT = 64;

/**
 * E.164 (or digits) plus the extension when there is one, so colleagues on
 * one switchboard number with different extensions stay separate.
 */
function phoneKey(raw: string): string | null {
  if (raw.length > MAX_PHONE_KEY_INPUT) return null;
  const number = raw.replaceAll(/\s+/g, ' ').trim();
  const ext = PHONE_EXTENSION.exec(number);
  const main = ext ? number.slice(0, ext.index).trim() : number;
  const suffix = ext ? `;ext=${ext[1]}` : '';
  const e164 = normalizePhoneToE164(main)?.e164;
  if (e164) return `phone:${e164}${suffix}`;
  const digits = main.replaceAll(/\D/g, '');
  return digits.length >= 6 ? `phone:${digits}${suffix}` : null;
}

function keysOf(draft: VCardContactDraft): string[] {
  const keys = draft.all_emails.map((e) => `email:${e.address}`);
  for (const phone of draft.all_phones) {
    const key = phoneKey(phone.number);
    if (key) keys.push(key);
  }
  if (draft.uid) keys.push(`uid:${draft.uid}`);
  return keys;
}

/**
 * Union-find over shared keys, so A↔B by email and B↔C by phone become one
 * contact. Groups keep the order of their first entry.
 */
function collapseEntries(entries: Entry[]): Group[] {
  const parent = entries.map((_, i) => i);
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  const owner = new Map<string, number>();
  entries.forEach((entry, i) => {
    for (const key of keysOf(entry.draft)) {
      const seen = owner.get(key);
      if (seen === undefined) {
        owner.set(key, i);
        continue;
      }
      const [a, b] = [find(seen), find(i)];
      if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
    }
  });

  const byRoot = new Map<number, Group>();
  entries.forEach((entry, i) => {
    const root = find(i);
    const group = byRoot.get(root);
    if (group) {
      group.draft = mergeDrafts(group.draft, entry.draft);
      group.entries.push(entry);
    } else {
      byRoot.set(root, { draft: entry.draft, entries: [entry] });
    }
  });
  return [...byRoot.values()];
}

function unionBy<T>(a: T[], b: T[], key: (item: T) => string): T[] {
  const seen = new Set(a.map(key));
  return [...a, ...b.filter((item) => !seen.has(key(item)))];
}

/** First entry wins for scalars; lists are unioned; notes are appended. */
function mergeDrafts(
  base: VCardContactDraft,
  other: VCardContactDraft
): VCardContactDraft {
  // A real name beats the email/phone stand-in of an unnamed entry.
  const named = base.unnamed && !other.unnamed ? other : base;
  return {
    display_name: named.display_name,
    all_emails: unionBy(base.all_emails, other.all_emails, (e) => e.address),
    all_phones: unionBy(
      base.all_phones,
      other.all_phones,
      (p) => phoneKey(p.number) ?? p.number
    ),
    addresses: unionBy(base.addresses, other.addresses, (a) =>
      JSON.stringify(a)
    ),
    ...definedOnly({
      unnamed: base.unnamed && other.unnamed,
      // Never borrow an unnamed entry's email/phone stand-in as a first name.
      first_name:
        named.first_name ?? (other.unnamed ? undefined : other.first_name),
      last_name: named.last_name ?? other.last_name,
      company: base.company ?? other.company,
      job_title: base.job_title ?? other.job_title,
      notes: mergeNotes(base.notes, other.notes),
      uid: base.uid ?? other.uid,
    }),
  };
}

function mergeNotes(a?: string, b?: string): string | undefined {
  if (a && b && !a.includes(b)) return `${a}\n\n${b}`;
  return a ?? b;
}
