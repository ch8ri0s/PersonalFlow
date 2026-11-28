// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.4 — the fields an `add-contact` proposal carries beyond a mailbox
 * proposal's one address and company, applied when the user approves it:
 *
 * - every email (`payload.emails`, the first one primary) as an `Email`
 *   entity and a `has_email` relation, ownership re-checked at approval
 *   (another live contact's address refuses the approval; an orphan `Email`
 *   with that address is reused);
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
import type { Entity } from '../../EntityService.types';
import { ContactInfoEntityFactory } from '../contactRelation/factories/ContactInfoEntityFactory';
import { diffSnapshots } from './approvalSnapshotDiff';
import { isEmail } from '../../entityType';
import {
  createdRow,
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
export function isMultiEmailProposal(
  payload: Record<string, unknown>
): boolean {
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

/** The `userId` a factory create takes: the agent, or none for the user. */
function factoryUserId(ctx: ApplierContext): string | undefined {
  return ctx.actor === ctx.user_id ? undefined : ctx.actor;
}

function entityFactory(ctx: ApplierContext): ContactInfoEntityFactory {
  return new ContactInfoEntityFactory({
    entityService: ctx.deps.entityService,
  });
}

/** Link `entity` from the contact; throws on failure. */
async function linkFromContact(
  ctx: ApplierContext,
  link: {
    contact_id: string;
    entity: Entity;
    created: boolean;
    relation_type: 'has_email' | 'has_phone';
    is_primary: boolean;
  },
  outcome: ApplierOutcome
): Promise<void> {
  if (link.created) outcome.touched.push(createdRow(link.entity.id));
  const relation = await relationshipServiceOf(ctx).createRelation({
    from: link.contact_id,
    to: link.entity.id,
    type: link.relation_type,
    properties: { is_primary: link.is_primary, type: 'other' },
    source: 'suggestion_approval',
    userId: ctx.actor,
  });
  if (!relation.success || !relation.data) {
    throw new Error(
      `Failed to create ${link.relation_type}: ${relation.error || 'Unknown error'}`
    );
  }
  outcome.touched.push(createdRow(relation.data.id));
}

/**
 * The `Email` entity to link for `address`, re-checked at approval: owned by
 * another live contact (added while the proposal waited) → throw, so the
 * approval rolls back and the proposal stays pending; an existing unowned
 * `Email` with that address → reused; otherwise created (the contact
 * factory's shape).
 */
async function emailEntityFor(
  ctx: ApplierContext,
  address: string,
  contactId: string
): Promise<{ entity: Entity; created: boolean }> {
  const ownership = ctx.deps.emailOwnership;
  if (!ownership) {
    throw new Error(
      'emailOwnership is required to approve a contact proposal with emails'
    );
  }
  const owner = await ownership.resolveContactIdByEmail(address);
  if (owner && owner !== contactId) {
    throw new Error(
      'An email in this proposal now belongs to another contact. Nothing was created; merge the proposal into that contact or dismiss it.'
    );
  }
  const found = await ownership.findByEmail(address);
  const orphan = found.success
    ? found.data?.find((entity) => isEmail(entity))
    : undefined;
  if (orphan) return { entity: orphan, created: false };
  const entity = await entityFactory(ctx).createEmailEntity(
    { address, type: 'other', is_verified: false },
    factoryUserId(ctx)
  );
  return { entity, created: true };
}

async function linkEmails(
  ctx: ApplierContext,
  emails: string[],
  contactId: string,
  outcome: ApplierOutcome
): Promise<void> {
  for (const [i, address] of emails.entries()) {
    const { entity, created } = await emailEntityFor(ctx, address, contactId);
    await linkFromContact(
      ctx,
      {
        contact_id: contactId,
        entity,
        created,
        relation_type: 'has_email',
        is_primary: i === 0,
      },
      outcome
    );
  }
}

/** Phones through the contact factory (E.164 normalisation, `name`). */
async function linkPhones(
  ctx: ApplierContext,
  phones: string[],
  contactId: string,
  outcome: ApplierOutcome
): Promise<void> {
  const factory = entityFactory(ctx);
  for (const [i, number] of phones.entries()) {
    const entity = await factory.createPhoneEntity(
      { number, type: 'other' },
      factoryUserId(ctx)
    );
    await linkFromContact(
      ctx,
      {
        contact_id: contactId,
        entity,
        created: true,
        relation_type: 'has_phone',
        is_primary: i === 0,
      },
      outcome
    );
  }
}

/**
 * Tags through `TagNormalizationService`. The contact's neighbourhood is
 * snapshotted around the step so the audit records the properties rewrite
 * (with its before-value) and the new `tagged_with` relations; new Tag
 * entities also come from the workflow's rowid watermark.
 */
async function normalizeTags(
  ctx: ApplierContext,
  contactId: string,
  outcome: ApplierOutcome
): Promise<void> {
  const normalizer = ctx.deps.tagNormalizer;
  if (!normalizer) {
    throw new Error('tagNormalizer is required to approve a contact with tags');
  }
  const before = ctx.snapshots?.snapshotEntityNeighbourhood(contactId) ?? [];
  await normalizer.normalizeEntityTags(contactId, ctx.actor);
  if (!ctx.snapshots) return;
  const after = ctx.snapshots.snapshotEntityNeighbourhood(contactId);
  outcome.touched.push(...diffSnapshots(before, after));
  const known = new Set(before.map((row) => `${row.table}:${row.id}`));
  for (const row of after) {
    if (row.table === 'relations' && !known.has(`relations:${row.id}`)) {
      outcome.touched.push(createdRow(row.id));
    }
  }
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
    throw new Error(
      `Failed to create note: ${written.error || 'Unknown error'}`
    );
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
  if (stringList(payload.tags).length > 0) {
    await normalizeTags(ctx, contactId, outcome);
  }
  const note = proposalNoteContent(payload);
  if (note) await writeNote(ctx, note, contactId, outcome);
}
