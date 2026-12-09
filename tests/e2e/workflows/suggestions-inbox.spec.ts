/**
 * Suggestions Review Inbox E2E — approve-apply + sync-conflict resolution
 * (gap-review 2026-08-07, deferred-work.md 2026-08-08 MED item #8: the
 * /suggestions route had ZERO e2e).
 *
 * Behavior classes pinned:
 *
 *  1. AI-suggestion APPROVE actually applies the suggestion payload — the
 *     approved `contact` suggestion's proposed values become a real Contact
 *     entity with exactly those field values (the
 *     ai-suggestion-update-drops-payload / silent-field-drop bug class), the
 *     suggestion's status flips to 'approved' in the DB, and the audit trail
 *     records the created entity. All read-backs go through real IPC
 *     (`suggestion:get` / `suggestion:auditHistory` / `kg:entity:get`) — no
 *     trust in renderer local state.
 *
 *  2. Sync-conflict per-field resolution (Story 53.2) — a seeded open
 *     `sync_conflicts` row renders as a SyncConflictCard on the same page,
 *     a mixed local/remote per-field choice persists EXACTLY the chosen
 *     values into the raw source-record layer (`contact_source_records`),
 *     writes one `sync_conflict_resolved` provenance observation per applied
 *     field, flips the row to resolved/manual, advances the `sync_status`
 *     base snapshot (the anti-reopen seal), and a repeat resolve is an AC7
 *     'already_resolved' no-op.
 *
 * Seeding reality (verified by reading src/): there is NO IPC channel that
 * creates `ai_suggestions` or `sync_conflicts` rows — suggestions are minted
 * main-side by the Gmail/LinkedIn scan pipelines
 * (src/plugins/gmail/handlers/gmailScanSuggestions.ts) and conflicts by the
 * sync engine (src/services/kg/sync/). Mocking `suggestion:list` (as the
 * sibling gmail-scan spec legitimately does for the SCAN pipeline) would make
 * approve/resolve read-backs meaningless here, so this spec seeds the two
 * rows through the app's own live SQLite handle via the double-gated
 * test-only `kg:system:execTestSql` channel, and the target
 * contact through the real `kg.workflow.createContact` IPC. Everything after
 * seeding — rendering, approve, resolve, read-back — exercises the real
 * production IPC surface.
 */
import { test, expect } from '../fixtures/electron-app.fixture';
import type { ElectronApplication, Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { isHiddenSource } from '../../../src/shared/hiddenSources';

// Story 89.3: while Gmail is hidden the empty pending tab says proposals come
// from a connected assistant; today's copy comes back on un-hide.
const EMPTY_PENDING_TITLE = isHiddenSource('gmail')
  ? 'Nothing to review yet'
  : 'No pending suggestions';

// ─── Live-DB access (seeding + persisted-value read-back) ─────────────────
//
// Seeds satellite tables that have no production write channel
// (ai_suggestions, sync-conflict records) through the app's OWN SQLite
// handle via the double-gated test-only `kg:system:execTestSql` channel
// (registered beside kg:system:resetTestState under TESTING=true only).
// The previous approach — opening a second better-sqlite3 connection from
// inside the main process via process.mainModule.require — broke on CI
// (module resolution differs) and risked WAL lock contention.

async function mainDbRun(
  mainWindow: Page,
  sql: string,
  params: unknown[]
): Promise<void> {
  const res = await mainWindow.evaluate(
    async ({ sql, params }) =>
      (await (globalThis as any).kg.invoke('kg:system:execTestSql', {
        sql,
        params,
        mode: 'run',
      })) as { success: boolean; error?: string },
    { sql, params }
  );
  if (!res.success) {
    throw new Error(`mainDbRun failed: ${res.error}\nSQL: ${sql}`);
  }
}

async function mainDbAll(
  mainWindow: Page,
  sql: string,
  params: unknown[]
): Promise<Array<Record<string, unknown>>> {
  const res = await mainWindow.evaluate(
    async ({ sql, params }) =>
      (await (globalThis as any).kg.invoke('kg:system:execTestSql', {
        sql,
        params,
        mode: 'all',
      })) as {
        success: boolean;
        error?: string;
        data?: Array<Record<string, unknown>>;
      },
    { sql, params }
  );
  if (!res.success) {
    throw new Error(`mainDbAll failed: ${res.error}\nSQL: ${sql}`);
  }
  return res.data ?? [];
}

// ─── Renderer IPC helpers ─────────────────────────────────────────────────

interface ServiceResultEnvelope<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
}

/**
 * Raw `window.kg.invoke` from the renderer — NO key transform in either
 * direction (unlike the typed clients), so channel payloads must already be
 * in the handler's expected casing (snake_case params).
 */
async function kgInvoke<T = unknown>(
  window: Page,
  channel: string,
  params: Record<string, unknown>
): Promise<ServiceResultEnvelope<T>> {
  return window.evaluate(
    async ({ channel, params }) => {
      const kg = (window as unknown as { kg?: { invoke: Function } }).kg;
      if (!kg?.invoke) throw new Error('window.kg.invoke missing');
      return (await kg.invoke(channel, params)) as ServiceResultEnvelope;
    },
    { channel, params }
  ) as Promise<ServiceResultEnvelope<T>>;
}

/** Create a contact through the real contact-workflow IPC (seeders.ts pattern). */
async function createContactViaIpc(
  window: Page,
  contactData: Record<string, unknown>
): Promise<string> {
  const result = await window.evaluate(async (data) => {
    const kg = (
      window as unknown as {
        kg?: { workflow?: { createContact: Function } };
      }
    ).kg;
    if (!kg?.workflow?.createContact) {
      return {
        ok: false as const,
        reason: 'kg.workflow.createContact missing',
      };
    }
    try {
      const r = (await kg.workflow.createContact({ data })) as {
        success: boolean;
        data?: { contact?: { id: string } };
        error?: string;
      };
      if (!r?.success || !r.data?.contact?.id) {
        return {
          ok: false as const,
          reason: r?.error ?? 'createContact returned no contact id',
        };
      }
      return { ok: true as const, contactId: r.data.contact.id };
    } catch (e) {
      return { ok: false as const, reason: (e as Error).message };
    }
  }, contactData);
  if (!result.ok) {
    throw new Error(`createContactViaIpc failed: ${result.reason}`);
  }
  return result.contactId;
}

// ─── Navigation ───────────────────────────────────────────────────────────

async function openSuggestionsPage(window: Page): Promise<void> {
  const link = window
    .locator('[data-testid="sidebar-nav-link-suggestions"]')
    .first();
  await link.click();
  await window.waitForURL(/#\/suggestions(\b|$)/, { timeout: 5000 });
  // Completion signal: the page header h1 (Suggestions.tsx → PageHeader).
  await expect(
    window.getByRole('heading', { level: 1, name: 'AI Suggestions' })
  ).toBeVisible({ timeout: 10_000 });
}

// ─── Seed constants ───────────────────────────────────────────────────────

const SUGGESTED_CONTACT = {
  first_name: 'Selma',
  last_name: 'Suggested',
  email: 'selma.suggested@e2e-seed.test',
  job_title: 'QA Alchemist',
};

const CONFLICT_LOCAL_PHONE = '+41 79 555 01 23';
const CONFLICT_REMOTE_PHONE = '+41 79 555 99 88';
const CONFLICT_BASE_PHONE = '+41 79 555 00 00';
const CONFLICT_REMOTE_FIRST_NAME = 'Kacey';
const CONFLICT_SOURCE = 'apple:default';

test.describe('Suggestions Review Inbox @regression @workflows', () => {
  test.afterEach(async ({ consoleMonitor, logCapture }) => {
    consoleMonitor.assertNoErrors([
      /DevTools/,
      /Download the React DevTools/,
      /React does not recognize/,
    ]);
    logCapture.assertNoFatalErrors();
  });

  test('approving a pending contact suggestion persists the proposed values as a real entity and flips the suggestion status', async ({
    mainWindow,
  }) => {
    // ── Seed one pending contact suggestion (real ai_suggestions row) ──
    const suggestionId = randomUUID();
    await mainDbRun(
      mainWindow,
      `INSERT INTO ai_suggestions
         (id, suggestion_type, payload, confidence, status, source_context)
       VALUES (?, 'contact', ?, 0.87, 'pending', 'gmail_scan')`,
      [suggestionId, JSON.stringify(SUGGESTED_CONTACT)]
    );

    // ── The seeded suggestion renders with its proposed values ─────────
    await openSuggestionsPage(mainWindow);

    const card = mainWindow.locator('[data-testid="suggestion-card"]');
    await expect(card).toHaveCount(1, { timeout: 10_000 });
    // Proposed values, not placeholders: display name from payload
    // first_name/last_name, secondary line from payload email
    // (SuggestionCard.getContactDisplayName / getSecondaryInfo).
    await expect(
      card.getByText('Selma Suggested', { exact: true })
    ).toBeVisible();
    await expect(
      card.getByText(SUGGESTED_CONTACT.email, { exact: true })
    ).toBeVisible();
    await expect(card.getByText('Contact', { exact: true })).toBeVisible();
    await expect(card.getByText('Source: gmail_scan')).toBeVisible();
    // FilterBar pending-count badge reads the REAL suggestion:counts channel.
    await expect(
      mainWindow.getByText('1 pending', { exact: true })
    ).toBeVisible();

    // ── Approve via the card button ────────────────────────────────────
    await card.getByRole('button', { name: 'Approve' }).click();

    // Completion signal: useSuggestions.approveSuggestion removes the card
    // from the list ONLY when the IPC result is success — a failed approve
    // keeps the card and this wait times out (honest failure).
    await expect(card).toHaveCount(0, { timeout: 10_000 });
    await expect(
      mainWindow.getByText(EMPTY_PENDING_TITLE, { exact: true })
    ).toBeVisible();
    // Story 89.3: no tag scan while the tag workflow's sources are all hidden.
    if (isHiddenSource('gmail') && isHiddenSource('calendar')) {
      await expect(
        mainWindow.getByRole('button', { name: 'Scan for tags' })
      ).toHaveCount(0);
    }

    // ── IPC read-back: status flip persisted ───────────────────────────
    const afterApprove = await kgInvoke<{ status: string }>(
      mainWindow,
      'suggestion:get',
      { id: suggestionId }
    );
    expect(afterApprove.success).toBe(true);
    expect(afterApprove.data?.status).toBe('approved');

    // ── IPC read-back: audit trail names the created entity ────────────
    const audit = await kgInvoke<Array<{ action: string; entityId?: string }>>(
      mainWindow,
      'suggestion:auditHistory',
      { id: suggestionId }
    );
    expect(audit.success).toBe(true);
    const entityCreated = (audit.data ?? []).find(
      (a) => a.action === 'entity_created'
    );
    expect(typeof entityCreated?.entityId).toBe('string');
    const createdEntityId = entityCreated!.entityId!;

    // ── IPC read-back: the entity carries EXACTLY the suggested values ──
    // This is the payload-drop pin: an approve path that flips status but
    // drops the payload (ai-suggestion-update-drops-payload bug class)
    // fails here, not at the toast.
    const entity = await kgInvoke<{
      firstName: string;
      lastName: string;
      jobTitle: string | null;
      email: string | null;
    }>(mainWindow, 'kg:entity:get', { id: createdEntityId });
    expect(entity.success).toBe(true);
    expect(entity.data?.firstName).toBe(SUGGESTED_CONTACT.first_name);
    expect(entity.data?.lastName).toBe(SUGGESTED_CONTACT.last_name);
    expect(entity.data?.jobTitle).toBe(SUGGESTED_CONTACT.job_title);
    expect(entity.data?.email).toBe(SUGGESTED_CONTACT.email);

    // ── IPC read-back: counts moved 1 pending → 1 approved ─────────────
    const counts = await kgInvoke<{ pending: number; approved: number }>(
      mainWindow,
      'suggestion:counts',
      {}
    );
    expect(counts.success).toBe(true);
    expect(counts.data?.pending).toBe(0);
    expect(counts.data?.approved).toBe(1);
  });

  test('resolving a sync conflict with mixed per-field choices persists exactly the chosen values and closes the conflict', async ({
    mainWindow,
  }) => {
    // ── Seed the target contact through the REAL workflow IPC ──────────
    const contactId = await createContactViaIpc(mainWindow, {
      first_name: 'Casey',
      last_name: 'Conflicted',
      email: 'casey.conflicted@e2e-seed.test',
    });

    // ── Seed one open sync_conflicts row against that contact ──────────
    // ident = the KG entity id (legacy-ident fallback path in
    // ConflictResolutionService.resolveTargetEntityId — no
    // contact_source_records mapping exists for this ident, so it is used
    // as the entity id directly). source 'apple:default' maps to the
    // 'apple' SourceConnector for remote-side writes.
    const conflictId = randomUUID();
    await mainDbRun(
      mainWindow,
      `INSERT INTO sync_conflicts
         (id, source, ident, base_payload, local_payload, remote_payload,
          local_version, remote_version, status)
       VALUES (?, ?, ?, ?, ?, ?, 'v-local-1', 'v-remote-1', 'open')`,
      [
        conflictId,
        CONFLICT_SOURCE,
        contactId,
        JSON.stringify({ first_name: 'Casey', phone: CONFLICT_BASE_PHONE }),
        JSON.stringify({ first_name: 'Casey', phone: CONFLICT_LOCAL_PHONE }),
        JSON.stringify({
          first_name: CONFLICT_REMOTE_FIRST_NAME,
          phone: CONFLICT_REMOTE_PHONE,
        }),
      ]
    );

    // ── The conflict card renders both sides' actual values ────────────
    await openSuggestionsPage(mainWindow);

    await expect(
      mainWindow.getByRole('heading', { level: 2, name: 'Sync Conflicts' })
    ).toBeVisible({ timeout: 10_000 });
    const conflictCard = mainWindow.locator(
      '[data-testid="sync-conflict-card"]'
    );
    await expect(conflictCard).toHaveCount(1);
    await expect(
      conflictCard.getByText(CONFLICT_REMOTE_FIRST_NAME, { exact: true })
    ).toBeVisible();
    await expect(
      conflictCard.getByText(CONFLICT_LOCAL_PHONE, { exact: true })
    ).toBeVisible();
    await expect(
      conflictCard.getByText(CONFLICT_REMOTE_PHONE, { exact: true })
    ).toBeVisible();
    // Base value evidence line for the phone field.
    await expect(
      conflictCard.getByText(`Base: ${CONFLICT_BASE_PHONE}`)
    ).toBeVisible();

    // ── Gate: Apply is disabled until at least one field is chosen ─────
    const applyButton = conflictCard.getByRole('button', {
      name: 'Apply Resolution',
    });
    await expect(applyButton).toBeDisabled();
    await expect(
      conflictCard.getByText(
        'Choose a value for at least one field before applying'
      )
    ).toBeVisible();

    // ── Mixed choice: remote wins first_name, local wins phone ─────────
    // The typed syncConflictClient deep-transforms response keys snake→camel,
    // so the payload seeded as first_name renders (and labels its fieldset)
    // as firstName — the DB read-backs below stay snake_case (raw SQL).
    const firstNameRow = conflictCard.getByRole('group', {
      name: 'Choose value for firstName',
    });
    const remoteFirstName = firstNameRow.getByRole('button', {
      name: new RegExp(CONFLICT_REMOTE_FIRST_NAME),
    });
    await remoteFirstName.click();
    await expect(remoteFirstName).toHaveAttribute('aria-pressed', 'true');

    const phoneRow = conflictCard.getByRole('group', {
      name: 'Choose value for phone',
    });
    // Escape nothing: match on the exact local phone substring.
    const localPhone = phoneRow.getByRole('button', {
      name: new RegExp(CONFLICT_LOCAL_PHONE.replace(/\+/g, '\\+')),
    });
    await localPhone.click();
    await expect(localPhone).toHaveAttribute('aria-pressed', 'true');

    await applyButton.click();

    // Completion signal: useSyncConflicts.resolve removes the card only on
    // IPC success; the section unmounts entirely once no conflicts remain.
    await expect(conflictCard).toHaveCount(0, { timeout: 10_000 });
    await expect(
      mainWindow.getByRole('heading', { level: 2, name: 'Sync Conflicts' })
    ).toHaveCount(0);

    // ── IPC read-back: no open conflicts remain ────────────────────────
    const openConflicts = await kgInvoke<unknown[]>(
      mainWindow,
      'kg:sync:conflict:listOpen',
      {}
    );
    expect(openConflicts.success).toBe(true);
    expect(openConflicts.data).toEqual([]);

    // ── DB read-back: conflict row resolved as 'manual' ────────────────
    const conflictRows = await mainDbAll(
      mainWindow,
      'SELECT status, resolution, resolved_at FROM sync_conflicts WHERE id = ?',
      [conflictId]
    );
    expect(conflictRows).toHaveLength(1);
    expect(conflictRows[0].status).toBe('resolved');
    expect(conflictRows[0].resolution).toBe('manual');
    expect(conflictRows[0].resolved_at).not.toBeNull();

    // ── DB read-back: the REMOTE choice landed in the 'apple' raw
    //    source record with exactly the chosen value ─────────────────────
    const appleRecords = await mainDbAll(
      mainWindow,
      "SELECT payload FROM contact_source_records WHERE entity_id = ? AND connector = 'apple'",
      [contactId]
    );
    expect(appleRecords).toHaveLength(1);
    const applePayload = JSON.parse(String(appleRecords[0].payload)) as Record<
      string,
      unknown
    >;
    expect(applePayload.first_name).toBe(CONFLICT_REMOTE_FIRST_NAME);
    // The remote phone must NOT have been applied — only first_name was
    // chosen from the remote side.
    expect(applePayload.phone).toBeUndefined();

    // ── DB read-back: the LOCAL choice landed in the 'manual' raw
    //    source record (merged, not wholesale-replaced) ──────────────────
    const manualRecords = await mainDbAll(
      mainWindow,
      "SELECT payload FROM contact_source_records WHERE entity_id = ? AND connector = 'manual'",
      [contactId]
    );
    const manualPayloads = manualRecords.map(
      (r) => JSON.parse(String(r.payload)) as Record<string, unknown>
    );
    const withPhone = manualPayloads.filter((p) => Object.hasOwn(p, 'phone'));
    expect(withPhone).toHaveLength(1);
    expect(withPhone[0].phone).toBe(CONFLICT_LOCAL_PHONE);

    // ── DB read-back: one provenance observation per applied field ─────
    // ObservationRepository.create packs category/content/source/properties
    // into the observations.data JSON column.
    const observationRows = await mainDbAll(
      mainWindow,
      "SELECT data FROM observations WHERE entity_id = ? AND observation_type = 'sync_conflict_resolved'",
      [contactId]
    );
    expect(observationRows).toHaveLength(2);
    const observationProps = observationRows.map(
      (r) =>
        (
          JSON.parse(String(r.data)) as {
            properties: {
              field: string;
              new_value: unknown;
              source: string;
              conflict_id: string;
            };
          }
        ).properties
    );
    const firstNameObs = observationProps.find((p) => p.field === 'first_name');
    expect(firstNameObs?.new_value).toBe(CONFLICT_REMOTE_FIRST_NAME);
    expect(firstNameObs?.source).toBe('apple');
    expect(firstNameObs?.conflict_id).toBe(conflictId);
    const phoneObs = observationProps.find((p) => p.field === 'phone');
    expect(phoneObs?.new_value).toBe(CONFLICT_LOCAL_PHONE);
    expect(phoneObs?.source).toBe('manual');

    // ── DB read-back: sync_status base snapshot advanced (anti-reopen) ──
    const statusRows = await mainDbAll(
      mainWindow,
      'SELECT remote_version, local_version FROM sync_status WHERE source = ? AND ident = ?',
      [CONFLICT_SOURCE, contactId]
    );
    expect(statusRows).toHaveLength(1);
    expect(statusRows[0].remote_version).toBe('v-remote-1');
    expect(statusRows[0].local_version).toBe('v-local-1');

    // ── AC7: resolving the same conflict again is a no-op ──────────────
    const again = await kgInvoke<{ outcome: string }>(
      mainWindow,
      'kg:sync:conflict:resolve',
      { conflict_id: conflictId, per_field_choices: { first_name: 'remote' } }
    );
    expect(again.success).toBe(true);
    expect(again.data?.outcome).toBe('already_resolved');
  });
});
