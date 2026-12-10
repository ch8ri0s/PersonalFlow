/**
 * Dedup E2E helpers — seed and read back through real `window.kg.*` IPC.
 *
 * The UI journeys in tests/e2e/duplicates/dedup-ui-end-to-end.spec.ts drive
 * every user action (open, pick, merge, dismiss, undo) through the screen;
 * these helpers only SEED the database and READ the persisted result, so an
 * assertion proves the action reached SQLite rather than just repainting.
 */
import type { Page } from '@playwright/test';

export type EntityType = 'Contact' | 'Company';

interface CreatedRelation {
  relation_type: string;
  to_entity_id: string;
}

/** Create a contact via the contact workflow (dedup-on-create disabled). */
export async function createContact(
  page: Page,
  data: Record<string, unknown>
): Promise<{ id: string; relations: CreatedRelation[] }> {
  const res = await page.evaluate(async (payload) => {
    const kg = (window as unknown as { kg?: any }).kg;
    const r = await kg.workflow.createContact({
      data: { ...payload, skip_deduplication: true },
    });
    return {
      id: r?.data?.contact?.id as string | undefined,
      relations: (r?.data?.created_relations ?? []) as CreatedRelation[],
      error: r?.error as string | undefined,
    };
  }, data);
  if (!res.id) {
    throw new Error(`createContact failed: ${res.error ?? 'no id'}`);
  }
  return { id: res.id, relations: res.relations };
}

/**
 * Create a Company entity directly — the contact workflow would upsert two
 * same-domain companies onto one, leaving nothing to deduplicate.
 */
export async function createCompany(
  page: Page,
  data: { name: string; domain: string }
): Promise<string> {
  const res = await page.evaluate(async (payload) => {
    const kg = (window as unknown as { kg?: any }).kg;
    const r = await kg.entity.create({ type: 'Company', data: payload });
    return { id: r?.data?.id as string | undefined, error: r?.error };
  }, data);
  if (!res.id) {
    throw new Error(`createCompany failed: ${JSON.stringify(res.error)}`);
  }
  return res.id;
}

/** Link a contact to a company with a works_at relation. */
export async function linkWorksAt(
  page: Page,
  contactId: string,
  companyId: string
): Promise<void> {
  const res = await page.evaluate(
    async ({ from, to }) => {
      const kg = (window as unknown as { kg?: any }).kg;
      const r = await kg.relation.create({ from, to, type: 'works_at' });
      return { ok: Boolean(r?.success), error: r?.error };
    },
    { from: contactId, to: companyId }
  );
  if (!res.ok) {
    throw new Error(`linkWorksAt failed: ${JSON.stringify(res.error)}`);
  }
}

/** Run full duplicate detection for one entity type. */
export async function detectDuplicates(
  page: Page,
  entityType: EntityType
): Promise<void> {
  const res = await page.evaluate(async (type) => {
    const kg = (window as unknown as { kg?: any }).kg;
    const r = await kg.duplicate.findAll({ entity_type: type });
    return { ok: Boolean(r?.success), error: r?.error };
  }, entityType);
  if (!res.ok) {
    throw new Error(`duplicate.findAll failed: ${JSON.stringify(res.error)}`);
  }
}

export interface GroupSummary {
  id: string;
  status: string;
  memberIds: string[];
}

/** Every duplicate group of a type, any status, with its member ids. */
export async function listGroups(
  page: Page,
  entityType: EntityType
): Promise<GroupSummary[]> {
  return page.evaluate(async (type) => {
    const kg = (window as unknown as { kg?: any }).kg;
    const res = await kg.duplicate.getGroups({
      filters: { entity_type: type },
      pagination: { limit: 100, offset: 0 },
      include_members: true,
    });
    const out: Array<{ id: string; status: string; memberIds: string[] }> = [];
    for (const g of res?.data?.groups ?? []) {
      const details = (await kg.duplicate.getGroup(g.id))?.data;
      out.push({
        id: g.id,
        status: details?.status ?? g.status,
        memberIds: (details?.members ?? []).map(
          (m: { entity_id: string }) => m.entity_id
        ),
      });
    }
    return out;
  }, entityType);
}

/** The group whose members include every id in `memberIds` (by membership, never by order). */
export async function groupContaining(
  page: Page,
  entityType: EntityType,
  memberIds: string[]
): Promise<GroupSummary> {
  const groups = await listGroups(page, entityType);
  const match = groups.find((g) =>
    memberIds.every((id) => g.memberIds.includes(id))
  );
  if (!match) {
    throw new Error(
      `No ${entityType} duplicate group contains ${memberIds.join(', ')}; groups: ${JSON.stringify(groups)}`
    );
  }
  return match;
}

/** Whether `kg.entity.get` still returns the entity (false once soft-deleted). */
export async function entityExists(page: Page, id: string): Promise<boolean> {
  return page.evaluate(async (entityId) => {
    const kg = (window as unknown as { kg?: any }).kg;
    const r = await kg.entity.get({ id: entityId });
    return Boolean(r?.data);
  }, id);
}

export interface ContactReadBack {
  firstName?: string;
  lastName?: string;
  emails: string[];
  phones: string[];
}

/** Read a contact through the projected (camelCase) entity get. */
export async function readContact(
  page: Page,
  id: string
): Promise<ContactReadBack | null> {
  return page.evaluate(async (entityId) => {
    const kg = (window as unknown as { kg?: any }).kg;
    const e = (await kg.entity.get({ id: entityId }))?.data;
    if (!e) return null;
    return {
      firstName: e.firstName,
      lastName: e.lastName,
      emails: (e.emails ?? []).map((x: { email?: string }) => x.email ?? ''),
      phones: (e.phones ?? []).map(
        (x: { phone?: string; number?: string }) => x.phone ?? x.number ?? ''
      ),
    };
  }, id);
}

/** Target ids of the current relations of one type leaving an entity. */
export async function relationTargets(
  page: Page,
  fromId: string,
  relationType: string
): Promise<string[]> {
  return page.evaluate(
    async ({ from, type }) => {
      const kg = (window as unknown as { kg?: any }).kg;
      const r = await kg.relation.query({
        from_entity_id: from,
        relation_type: type,
      });
      return ((r?.data ?? []) as Array<{ to_entity_id: string }>).map(
        (rel) => rel.to_entity_id
      );
    },
    { from: fromId, type: relationType }
  );
}

/**
 * Soft-delete an entity behind the UI's back (used to make a merge fail
 * deterministically: the open review still references it).
 */
export async function deleteEntity(page: Page, id: string): Promise<void> {
  const res = await page.evaluate(async (entityId) => {
    const kg = (window as unknown as { kg?: any }).kg;
    const r = await kg.entity.delete({ id: entityId });
    return { ok: Boolean(r?.success), error: r?.error };
  }, id);
  if (!res.ok) {
    throw new Error(`entity.delete failed: ${JSON.stringify(res.error)}`);
  }
}

/**
 * Map the side-by-side card's short id ("ID: 8b19eceb...") back to one of
 * the seeded ids. The review puts `members[0]` on side A (the survivor), and
 * member order is not the seed order, so tests derive roles from the screen.
 */
export function resolveShownId(
  shownText: string,
  candidates: string[]
): string {
  const prefix = shownText
    .replace(/^ID:\s*/, '')
    .replace(/\.+$/, '')
    .trim();
  const match = candidates.find((id) => id.startsWith(prefix));
  if (!prefix || !match) {
    throw new Error(
      `Cannot resolve "${shownText}" among ${candidates.join(', ')}`
    );
  }
  return match;
}

/** Everything a contact owns that a merge moves and an undo must give back. */
export interface ContactOwnership {
  /** Email addresses, as projected on the contact (sorted). */
  emails: string[];
  /** Phone numbers, as projected on the contact (sorted, E.164). */
  phones: string[];
  /** Email entity ids behind `has_email` relations (sorted). */
  hasEmail: string[];
  /** Phone entity ids behind `has_phone` relations (sorted). */
  hasPhone: string[];
  /** Company ids behind `works_at` relations (sorted). */
  worksAt: string[];
}

const sorted = (values: string[]): string[] =>
  [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

/** Snapshot what a contact owns, read back over IPC. */
export async function contactOwnership(
  page: Page,
  id: string
): Promise<ContactOwnership> {
  const contact = await readContact(page, id);
  if (!contact) throw new Error(`contactOwnership: ${id} is not readable`);
  return {
    emails: sorted(contact.emails),
    phones: sorted(contact.phones),
    hasEmail: sorted(await relationTargets(page, id, 'has_email')),
    hasPhone: sorted(await relationTargets(page, id, 'has_phone')),
    worksAt: sorted(await relationTargets(page, id, 'works_at')),
  };
}
