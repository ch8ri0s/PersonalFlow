/**
 * E2E test seeders — populate an isolated test database via real IPC.
 *
 * Each test fixture launches Electron with a fresh userData directory
 * (see electron-app.fixture.ts), giving every test an empty database.
 * Tests that need pre-loaded data import these helpers and call them
 * after the app is ready.
 *
 * Design constraints (from docs/superpowers/specs/2026-04-07-e2e-test-suite-design.md):
 * - Seed via `window.kg.*` IPC only. No raw SQL, no backdoors.
 * - Deterministic data — same call twice produces the same records.
 * - Return the IDs of created entities so tests can assert against them.
 *
 * Seeding payload notes:
 * - Backend is snake_case (first_name, last_name, job_title, ...).
 * - Relation types are LOWERCASE (works_at, has_email, has_phone).
 * - Companies are created *implicitly* by setting contact_data.company to
 *   a string — ContactRelationService upserts the Company entity and
 *   attaches a `works_at` relation with `create_relations: true` (the IPC
 *   default). The returned `created_relations[]` on the contact result
 *   contains the `works_at` relation whose `to_entity_id` is the company
 *   entity ID, so we can harvest company IDs without a search roundtrip.
 */
import type { Page } from '@playwright/test';
import {
  SEED_COMPANIES,
  SEED_CONTACTS,
  SEED_DUPLICATE_PAIRS,
} from './seed-data';

type SeedResult = { ok: true; value: unknown } | { ok: false; reason: string };

/**
 * Create a single contact via `window.kg.workflow.createContact` and
 * return the contact entity ID plus the IDs of any `works_at` relations
 * (which point at implicitly-created Company entities).
 */
export async function createContactViaIpc(
  window: Page,
  contactData: Record<string, unknown>
): Promise<{ contactId: string; worksAtCompanyIds: string[] }> {
  const result = await window.evaluate(async (data): Promise<SeedResult> => {
    const kg = (window as unknown as { kg?: any }).kg;
    if (!kg?.workflow?.createContact) {
      return {
        ok: false,
        reason: 'window.kg.workflow.createContact missing',
      };
    }
    try {
      const r = await kg.workflow.createContact({ data });
      return { ok: true, value: r };
    } catch (e) {
      return { ok: false, reason: (e as Error).message };
    }
  }, contactData);

  if (!result.ok) {
    throw new Error(`seedMinimal: createContact IPC failed: ${result.reason}`);
  }

  // ServiceResult<ContactCreationResult> envelope:
  //   { success: boolean, data?: { contact, created_relations, ... }, error? }
  const envelope = result.value as {
    success: boolean;
    data?: {
      contact: { id: string };
      created_relations: Array<{
        relation_type: string;
        to_entity_id: string;
      }>;
    };
    error?: string;
  };

  if (!envelope?.success || !envelope.data?.contact?.id) {
    throw new Error(
      `seedMinimal: createContact returned failure: ${envelope?.error ?? 'no error message'}`
    );
  }

  const worksAtCompanyIds = (envelope.data.created_relations ?? [])
    .filter((r) => r.relation_type === 'works_at')
    .map((r) => r.to_entity_id);

  return { contactId: envelope.data.contact.id, worksAtCompanyIds };
}

/**
 * Derive the company name for a seed contact by matching the email
 * domain against SEED_COMPANIES. Returns undefined for contacts whose
 * email domain does not match any known seed company (e.g. @example.com).
 */
function companyForContact(email: string): string | undefined {
  const domain = email.split('@')[1];
  if (!domain) return undefined;
  return SEED_COMPANIES.find((c) => c.domain === domain)?.name;
}

/**
 * Seed the minimal dataset: 10 contacts from SEED_CONTACTS, each with a
 * company derived from their email domain (resulting in 3 implicit
 * Company entities — Acme Corp, Globex Industries, Initech — matching
 * SEED_COMPANIES).
 *
 * Contacts whose email domain is example.com have no company.
 *
 * Returns:
 *   - contactIds: entity IDs in the same order as SEED_CONTACTS
 *   - companyIds: deduplicated company entity IDs (order not guaranteed)
 */
export async function seedMinimal(window: Page): Promise<{
  contactIds: string[];
  companyIds: string[];
}> {
  const contactIds: string[] = [];
  const companyIdSet = new Set<string>();

  for (const seed of SEED_CONTACTS) {
    const company = companyForContact(seed.email);
    const payload: Record<string, unknown> = {
      first_name: seed.first_name,
      last_name: seed.last_name,
      email: seed.email,
      phone: seed.phone,
      job_title: seed.job_title,
    };
    if (company) {
      payload.company = company;
    }

    const { contactId, worksAtCompanyIds } = await createContactViaIpc(
      window,
      payload
    );
    contactIds.push(contactId);
    for (const id of worksAtCompanyIds) {
      companyIdSet.add(id);
    }
  }

  return {
    contactIds,
    companyIds: Array.from(companyIdSet),
  };
}

/**
 * Seed the duplicate-detection dataset: for each pair in
 * SEED_DUPLICATE_PAIRS, create both the original and the duplicate so
 * the duplicate-detection workflow has pairs to find.
 *
 * Returns:
 *   - contactIds: flat list of all created contact IDs (originals
 *     interleaved with duplicates)
 *   - duplicatePairIds: tuples of [originalId, duplicateId] in the same
 *     order as SEED_DUPLICATE_PAIRS
 */
export async function seedDuplicates(window: Page): Promise<{
  contactIds: string[];
  duplicatePairIds: Array<[string, string]>;
}> {
  const contactIds: string[] = [];
  const duplicatePairIds: Array<[string, string]> = [];

  for (const pair of SEED_DUPLICATE_PAIRS) {
    const originalPayload = {
      first_name: pair.original.first_name,
      last_name: pair.original.last_name,
      email: pair.original.email,
      // Disable auto-deduplication so both records land in the DB and
      // can be surfaced by the duplicate-detection workflow under test.
      // Without this, the second create may be silently merged into
      // the first by ContactWorkflowService.
      skip_deduplication: true,
    };
    const duplicatePayload = {
      first_name: pair.duplicate.first_name,
      last_name: pair.duplicate.last_name,
      email: pair.duplicate.email,
      skip_deduplication: true,
    };

    const { contactId: originalId } = await createContactViaIpc(
      window,
      originalPayload
    );
    const { contactId: duplicateId } = await createContactViaIpc(
      window,
      duplicatePayload
    );

    contactIds.push(originalId, duplicateId);
    duplicatePairIds.push([originalId, duplicateId]);
  }

  // Run full duplicate detection so the duplicate_groups table is
  // populated with the pairs above. Without this step the records
  // exist but the Duplicates page shows an empty list — that was the
  // root cause of the pre-seeder "duplicate tests pass with 0 pairs"
  // coverage lie in duplicate-detection.spec.ts.
  const detectResult = await window.evaluate(async (): Promise<SeedResult> => {
    const kg = (window as unknown as { kg?: any }).kg;
    if (!kg?.duplicate?.findAll) {
      return {
        ok: false,
        reason: 'window.kg.duplicate.findAll missing',
      };
    }
    try {
      const r = await kg.duplicate.findAll({ entity_type: 'Contact' });
      return { ok: true, value: r };
    } catch (e) {
      return { ok: false, reason: (e as Error).message };
    }
  });

  if (!detectResult.ok) {
    throw new Error(
      `seedDuplicates: duplicate.findAll IPC failed: ${detectResult.reason}`
    );
  }

  return { contactIds, duplicatePairIds };
}
