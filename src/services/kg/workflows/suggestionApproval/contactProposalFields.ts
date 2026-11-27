// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.4 — the fields an `add-contact` proposal carries beyond a mailbox
 * proposal's one address and company, applied when the user approves it:
 *
 * - every email (`payload.emails`, the first one primary) as an `Email`
 *   entity and a `has_email` relation;
 * - every phone (`payload.phones`, normalised to E.164 when possible, the
 *   first one primary) as a `Phone` entity and a `has_phone` relation;
 * - the tags (`payload.tags`), normalised into `Tag` entities and
 *   `tagged_with` relations by the shared `TagNormalizationService`;
 * - the note (`payload.note` with `payload.how_we_met`) as the contact's
 *   markdown note, written last.
 *
 * Each piece runs inside the approval transaction and throws on failure, so
 * the whole approval rolls back and the proposal stays pending: approving
 * creates the contact with every field the assistant sent, or nothing. A
 * payload without one of these fields skips that piece, so mailbox
 * proposals approve exactly as before.
 *
 * Agent-only keys never reach entity properties: `note` and `how_we_met`
 * become the note, not properties ({@link contactEntityProperties}).
 */
import { normalizePhoneToE164 } from '../../contacts/phoneNumberUtils';
import {
  createdRow,
  createEntity,
  type ApplierContext,
  type ApplierOutcome,
} from './applierPrimitives';

const NOTE_TITLE = 'Initial Notes';

/** The non-empty strings of `value`, trimmed, in order. */
function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string')
    .map((item) => item.trim())
    .filter((item) => item !== '');
}

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== ''
    ? value.trim()
    : undefined;
}

/** An `add-contact` proposal lists its addresses in `payload.emails`. */
export function isMultiEmailProposal(payload: Record<string, unknown>): boolean {
  return stringList(payload.emails).length > 0;
}

/**
 * A contact proposal's entity properties: the lists in the shape the
 * contact form stores (`emails[{address,type,is_primary}]`,
 * `phones[{number,type,is_primary}]`), `title` mirroring `job_title`, and
 * the note text removed. Called on a payload already stripped of
 * provenance, the agent's confidence, the duplicate flag and the company.
 */
export function contactEntityProperties(
  payload: Record<string, unknown>
): Record<string, unknown> {
  const properties: Record<string, unknown> = { ...payload };
  delete properties.note;
  delete properties.how_we_met;

  const emails = stringList(payload.emails);
  if (emails.length > 0) {
    properties.emails = emails.map((address, i) => ({
      address,
      type: 'other',
      is_primary: i === 0,
    }));
  }
  const phones = stringList(payload.phones);
  if (phones.length > 0) {
    properties.phones = phones.map((number, i) => ({
      number,
      type: 'other',
      is_primary: i === 0,
    }));
  }
  const tags = stringList(payload.tags);
  if (tags.length > 0) properties.tags = tags;
  const jobTitle = text(payload.job_title);
  if (jobTitle && !text(payload.title)) properties.title = jobTitle;
  return properties;
}

function relationshipServiceOf(ctx: ApplierContext) {
  const { relationshipService } = ctx.deps;
  if (!relationshipService) {
    throw new Error(
      'relationshipService is required to approve a contact proposal with emails or phones'
    );
  }
  return relationshipService;
}

/** Create `type` entity and link it from the contact; throws on failure. */
async function createLinked(
  ctx: ApplierContext,
  link: {
    contactId: string;
    entityType: 'Email' | 'Phone';
    data: Record<string, unknown>;
    relationType: 'has_email' | 'has_phone';
    isPrimary: boolean;
  },
  outcome: ApplierOutcome
): Promise<void> {
  const created = await createEntity(ctx, link.entityType, link.data);
  if (!created.success || !created.data) {
    throw new Error(
      `Failed to create ${link.entityType}: ${created.error || 'Unknown error'}`
    );
  }
  outcome.touched.push(createdRow(created.data.id));
  const relation = await relationshipServiceOf(ctx).createRelation({
    from: link.contactId,
    to: created.data.id,
    type: link.relationType,
    properties: { is_primary: link.isPrimary, type: 'other' },
    source: 'suggestion_approval',
    userId: ctx.actor,
  });
  if (!relation.success || !relation.data) {
    throw new Error(
      `Failed to create ${link.relationType}: ${relation.error || 'Unknown error'}`
    );
  }
  outcome.touched.push(createdRow(relation.data.id));
}

async function linkEmails(
  ctx: ApplierContext,
  emails: string[],
  contactId: string,
  outcome: ApplierOutcome
): Promise<void> {
  for (const [i, address] of emails.entries()) {
    await createLinked(
      ctx,
      {
        contactId,
        entityType: 'Email',
        data: { address, type: 'other', is_verified: false },
        relationType: 'has_email',
        isPrimary: i === 0,
      },
      outcome
    );
  }
}

async function linkPhones(
  ctx: ApplierContext,
  phones: string[],
  contactId: string,
  outcome: ApplierOutcome
): Promise<void> {
  for (const [i, raw] of phones.entries()) {
    const normalized = normalizePhoneToE164(raw);
    await createLinked(
      ctx,
      {
        contactId,
        entityType: 'Phone',
        data: {
          number: normalized?.e164 ?? raw,
          type: 'other',
          country: normalized?.country ?? undefined,
          country_code: normalized?.country ?? undefined,
          original_number:
            normalized && normalized.e164 !== raw ? raw : undefined,
        },
        relationType: 'has_phone',
        isPrimary: i === 0,
      },
      outcome
    );
  }
}

async function normalizeTags(
  ctx: ApplierContext,
  contactId: string
): Promise<void> {
  const normalizer = ctx.deps.tagNormalizer;
  if (!normalizer) {
    throw new Error('tagNormalizer is required to approve a contact with tags');
  }
  await normalizer.normalizeEntityTags(contactId, ctx.actor);
}

/** The note body, as `add-contact` always wrote it. */
export function proposalNoteContent(
  payload: Record<string, unknown>
): string | null {
  const howWeMet = text(payload.how_we_met);
  const note = text(payload.note);
  if (!howWeMet && !note) return null;
  return [
    howWeMet ? `## How we met\n${howWeMet}\n` : '',
    note ? `## Notes\n${note}\n` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

async function writeNote(
  ctx: ApplierContext,
  content: string,
  contactId: string,
  outcome: ApplierOutcome
): Promise<void> {
  const writer = ctx.deps.noteWriter;
  if (!writer) {
    throw new Error('noteWriter is required to approve a contact with a note');
  }
  const written = await writer.addNote({
    contactId,
    content,
    title: NOTE_TITLE,
    format: 'markdown',
    userId: ctx.actor,
  });
  if (!written.success || !written.data) {
    throw new Error(`Failed to create note: ${written.error || 'Unknown error'}`);
  }
  outcome.touched.push(createdRow(written.data.id));
}

/**
 * Apply an approved contact proposal's extra fields to the contact just
 * created. The note goes last: it writes a file, the one step a database
 * rollback cannot undo.
 */
export async function applyContactProposalFields(
  ctx: ApplierContext,
  payload: Record<string, unknown>,
  contactId: string,
  outcome: ApplierOutcome
): Promise<void> {
  const emails = stringList(payload.emails);
  if (emails.length > 0) await linkEmails(ctx, emails, contactId, outcome);
  const phones = stringList(payload.phones);
  if (phones.length > 0) await linkPhones(ctx, phones, contactId, outcome);
  if (stringList(payload.tags).length > 0) await normalizeTags(ctx, contactId);
  const note = proposalNoteContent(payload);
  if (note) await writeNote(ctx, note, contactId, outcome);
}
