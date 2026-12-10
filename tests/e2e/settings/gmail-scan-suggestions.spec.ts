/**
 * Gmail in-app scan → suggestions E2E (gap-review 2026-08-07, MED item #7).
 *
 * Pins the behavior class: "a user inside the app (post-onboarding) can
 * trigger a Gmail scan and the discovered senders land in a reviewable
 * suggestions surface" — with the gmail:* main-process IPC surface mocked
 * (the pattern of the since-deleted Gmail onboarding e2e specs), so it runs without
 * OAuth/network.
 *
 * REALITY CHECK vs the gap item's wording (verified by reading src/):
 *
 *  - The gap item names GmailSuggestionsPanel / "settings Gmail card" as the
 *    scan trigger. Neither is reachable:
 *      * GmailSuggestionsPanel (gmail-scan-now-button + GmailScanProgress UI
 *        + renderer-driven gmail:scan:createSuggestions) mounts only via
 *        ContactIntelligencePanel → AIAssistantPanel, and AIAssistantPanel
 *        has NO mount site (see the fixme'd test below — PRODUCT BUG).
 *      * The settings Gmail card's Refresh maps to
 *        gmail:forceReloadCredentials (useIntegrationStatus.ts
 *        invokeRefreshChannel) — it never starts a scan.
 *  - The ONE reachable in-app trigger is the Suggestions inbox
 *    (/suggestions, SuggestionsInbox → useSuggestionsInbox.useGmailScanTrigger):
 *      * empty inbox auto-triggers `gmail:refresh { force: true }`
 *        (kg.invoke — raw channel, NO key transform),
 *      * the renderer then POLLS `gmail:scan:progress` every 2 s (this surface
 *        has no push-event listener and no progress UI — that UI lives only in
 *        the unreachable panel),
 *      * on observing status 'completed' it re-queries `suggestion:list` /
 *        `suggestion:counts` (typed client, snake_case↔camelCase transform)
 *        and renders the created suggestions.
 *      * suggestion creation itself happens main-side (gmailScanSuggestions.ts
 *        setupScanProgressListener auto-runs createSuggestionsFromScan on
 *        completion) — the renderer never invokes gmail:scan:createSuggestions
 *        on this path, so this spec's mock mirrors that: the canned suggestion
 *        rows become visible to suggestion:list exactly at scan completion.
 *
 * What a failure here means: the empty-inbox auto-trigger regressed, the
 * progress-poll completion detection regressed, the post-completion re-query
 * regressed, or the inbox stopped rendering what the backend returned.
 */
import { test, expect } from '../fixtures/fresh-electron-app.fixture';
import type { Page } from 'playwright';
import { isHiddenSource } from '../../../src/shared/hiddenSources';

/** Handlers register asynchronously during boot — replace them only after
 *  the main process reports ready, or the late real registration wins. */
async function waitForServicesReady(mainWindow: Page): Promise<void> {
  await expect
    .poll(async () =>
      mainWindow.evaluate(async () => {
        const res = await (
          window as unknown as { kg: any }
        ).kg.isServicesReady();
        return res?.data?.ready === true;
      })
    )
    .toBe(true);
}

interface GmailScanMockState {
  refreshCalls: unknown[];
  progressPolls: number;
  servedStatuses: string[];
  listCalls: unknown[];
  suggestionRows: unknown[];
  scan: {
    status: string;
    total: number;
    scanned: number;
    discovered: number;
  };
}

// Registered only while Gmail is visible (AD-31, Story 89.3): while Gmail is
// hidden the Suggestions view starts no scan, so this positive suite has
// nothing to drive. Conditional registration rather than test.skip(), like
// Story 89.2's e2e (Sonar S1607); the suite comes back as is on un-hide.
if (!isHiddenSource('gmail')) {
  test.describe('Gmail in-app scan → suggestions inbox @regression @settings @integrations @gmail', () => {
    test.afterEach(async ({ consoleMonitor, logCapture }) => {
      consoleMonitor.assertNoErrors([
        /DevTools/,
        /Download the React DevTools/,
        /React does not recognize/,
      ]);
      logCapture.assertNoFatalErrors();
    });

    test('empty inbox auto-triggers gmail:refresh; scan completion surfaces the discovered senders as suggestion cards', async ({
      electronApp,
      mainWindow,
    }) => {
      await waitForServicesReady(mainWindow);

      // ─── 1. Mock the gmail scan + suggestion IPC surface in MAIN ─────────
      //
      // gmail:refresh drives a fake scan state machine (scanning → completed
      // over ~1.6 s). Mirroring production main-side behavior
      // (gmailScanSuggestions.ts auto-creates suggestions on the
      // 'completed' progress event), the canned suggestion rows become
      // visible to suggestion:list exactly when the scan completes — so
      // suggestions rendering in the inbox proves the renderer observed
      // completion and re-queried, not that the list was pre-seeded.
      await electronApp.evaluate(async ({ ipcMain }) => {
        const g = globalThis as unknown as {
          __gmailScanE2E?: GmailScanMockState;
        };
        g.__gmailScanE2E = {
          refreshCalls: [],
          progressPolls: 0,
          servedStatuses: [],
          listCalls: [],
          suggestionRows: [],
          scan: { status: 'idle', total: 0, scanned: 0, discovered: 0 },
        };
        const state = g.__gmailScanE2E;

        // The three senders the fake scan "discovers". Snake_case: these rows
        // cross the typed suggestion client which deep-transforms keys to
        // camelCase for the renderer (backend snake_case / renderer camelCase).
        const DISCOVERED = [
          {
            first_name: 'Alice',
            last_name: 'Anderson',
            email: 'alice.anderson@example.com',
          },
          {
            first_name: 'Bob',
            last_name: 'Brown',
            email: 'bob.brown@example.com',
          },
          {
            first_name: 'Carol',
            last_name: 'Chen',
            email: 'carol.chen@example.com',
          },
        ];

        const removeIfRegistered = (channel: string) => {
          try {
            ipcMain.removeHandler(channel);
          } catch {
            // already absent
          }
        };

        removeIfRegistered('gmail:getStatus');
        ipcMain.handle('gmail:getStatus', async () => ({
          success: true,
          data: {
            connected: true,
            authenticated: true,
            integration_id: 'mock-integration-id',
            email: 'test@example.com',
          },
        }));

        removeIfRegistered('gmail:refresh');
        ipcMain.handle('gmail:refresh', async (_event, payload) => {
          state.refreshCalls.push(payload);
          const scan = state.scan;
          scan.status = 'scanning';
          scan.total = 40;
          scan.scanned = 0;
          scan.discovered = 0;
          let tick = 0;
          const timer = setInterval(() => {
            tick += 1;
            scan.scanned = Math.min(scan.total, tick * 10);
            scan.discovered = Math.min(DISCOVERED.length, tick);
            if (scan.scanned >= scan.total) {
              clearInterval(timer);
              scan.status = 'completed';
              scan.discovered = DISCOVERED.length;
              // Auto-create step (main-side in production): suggestions exist
              // from this moment on — count derived from what the scan
              // discovered, not an independent constant.
              state.suggestionRows = DISCOVERED.map((d, i) => ({
                id: `e2e-suggestion-${i + 1}`,
                suggestion_type: 'contact',
                payload: { ...d },
                confidence: [0.92, 0.85, 0.71][i],
                status: 'pending',
                source_context: 'gmail_scan',
                created_at: new Date().toISOString(),
                updated_at: new Date().toISOString(),
              }));
            }
          }, 400);
          return { success: true, data: { scan_started: true } };
        });

        // The inbox POLLS this channel every 2 s to detect completion
        // (useSuggestionsInbox.ts). Raw kg.invoke — no key transform.
        removeIfRegistered('gmail:scan:progress');
        ipcMain.handle('gmail:scan:progress', async () => {
          state.progressPolls += 1;
          state.servedStatuses.push(state.scan.status);
          return {
            success: true,
            data: {
              status: state.scan.status,
              total_emails: state.scan.total,
              scanned_emails: state.scan.scanned,
              discovered_contacts: state.scan.discovered,
              discovered_companies: 0,
              duplicates_skipped: 0,
              noise_filtered: 0,
              started_at: new Date().toISOString(),
              scan_rate_per_minute: 600,
              estimated_remaining_seconds: 0,
            },
          };
        });

        removeIfRegistered('suggestion:list');
        ipcMain.handle('suggestion:list', async (_event, params) => {
          state.listCalls.push(params);
          const status = (params as { status?: string } | undefined)?.status;
          return {
            success: true,
            data: status === 'pending' ? state.suggestionRows : [],
          };
        });

        removeIfRegistered('suggestion:counts');
        ipcMain.handle('suggestion:counts', async () => ({
          success: true,
          data: {
            pending: state.suggestionRows.length,
            approved: 0,
            dismissed: 0,
            deferred: 0,
            total: state.suggestionRows.length,
          },
        }));
      });

      // ─── 2. Navigate to the Suggestions inbox via the sidebar ────────────
      await mainWindow
        .locator('[data-testid="sidebar-nav-link-suggestions"]')
        .first()
        .click();
      await mainWindow.waitForURL(/#\/suggestions(\b|$)/, { timeout: 5000 });

      // ─── 3. The empty inbox auto-triggers the scan ───────────────────────
      // useSuggestionsInbox: pending count 0 + no suggestions → ONE
      // gmail:refresh with EXACTLY { force: true } (raw invoke payload — a
      // renamed/renested key would fail the strict Zod schema in production).
      await expect
        .poll(
          async () =>
            electronApp.evaluate(() => {
              const g = globalThis as unknown as {
                __gmailScanE2E?: GmailScanMockState;
              };
              return g.__gmailScanE2E?.refreshCalls.length ?? 0;
            }),
          { timeout: 10_000 }
        )
        .toBeGreaterThan(0);
      const firstRefreshPayload = await electronApp.evaluate(() => {
        const g = globalThis as unknown as {
          __gmailScanE2E?: GmailScanMockState;
        };
        return g.__gmailScanE2E?.refreshCalls[0];
      });
      expect(firstRefreshPayload).toEqual({ force: true });

      // ─── 4. Completion → suggestions render (exact values) ───────────────
      // The rows only exist server-side AFTER the fake scan completed, so the
      // cards appearing proves: progress polled → 'completed' observed →
      // suggestion:list re-queried → rows rendered. Exactly the 3 discovered
      // senders — no more, no fewer.
      const cards = mainWindow.locator('[data-testid="suggestion-card"]');
      await expect(cards).toHaveCount(3, { timeout: 15_000 });
      await expect(
        mainWindow.getByText('Alice Anderson', { exact: true })
      ).toBeVisible();
      await expect(
        mainWindow.getByText('Bob Brown', { exact: true })
      ).toBeVisible();
      await expect(
        mainWindow.getByText('Carol Chen', { exact: true })
      ).toBeVisible();
      // Secondary line renders the sender email (SuggestionCard contact
      // dispatch) — pin one exact persisted value end-to-end.
      await expect(
        mainWindow.getByText('alice.anderson@example.com', { exact: true })
      ).toBeVisible();

      // Counts re-query after completion drives the pending badge.
      await expect(
        mainWindow.getByText('3 pending', { exact: true })
      ).toBeVisible({ timeout: 10_000 });

      // ─── 5. Main-side read-back: the renderer really polled progress and
      //        the poll stream ended on 'completed' ────────────────────────
      const pollState = await electronApp.evaluate(() => {
        const g = globalThis as unknown as {
          __gmailScanE2E?: GmailScanMockState;
        };
        return {
          progressPolls: g.__gmailScanE2E?.progressPolls ?? 0,
          servedStatuses: g.__gmailScanE2E?.servedStatuses ?? [],
        };
      });
      expect(pollState.progressPolls).toBeGreaterThan(0);
      expect(pollState.servedStatuses.at(-1)).toBe('completed');
    });
  });
}

// The pin below is true whether Gmail is hidden or not, so it stays registered.
test.describe('Gmail scan panel entry point @regression @settings @integrations @gmail', () => {
  /**
   * PRODUCT BUG (pipeline-built-no-entry-trigger class) — the dedicated Gmail
   * scan surface is DEAD CODE: built, tested, exported, never mounted.
   *
   * Evidence (static reachability, verified 2026-08-09 on this branch):
   *   - `grep -rn "AIAssistantPanel" src/renderer` → the ONLY consumer outside
   *     components/AIAssistant/ is its own unit test. No route in
   *     src/renderer/src/layout/AppRoutes.tsx, no layout mount.
   *     AiChatSidebar.tsx imports only the AIContextualChat sub-component.
   *   - GmailSuggestionsPanel (with `gmail-scan-now-button`,
   *     `gmail-suggestions-panel-refresh-button`, GmailScanProgress UI, and the
   *     renderer-driven gmail:scan:createSuggestions call via
   *     useGmailScan/GmailPanelContent) mounts ONLY via
   *     ContactIntelligencePanel → AIAssistantPanel
   *     (src/renderer/src/components/AIAssistant/AIAssistantPanel.tsx) —
   *     therefore unreachable by any user.
   *   - The settings Gmail card offers no scan either: its Refresh action maps
   *     to gmail:forceReloadCredentials
   *     (src/renderer/src/hooks/app/useIntegrationStatus.ts), and
   *     IntegrationDetailDialog wires onTriggerImport only for macContacts
   *     (src/renderer/src/components/settings/panels/IntegrationsPanel.tsx).
   *
   * Root cause (confirmed 2026-08-10, decision memo: bug-train team
   * D-gmail-dead-surface, deferred-work.md 2026-08-09 MED item): story 38-5
   * ("Mount AI Chat Panel in Right Sidebar", status done) deliberately kept
   * AiChatSidebar as the thin shell rendering ONLY AIContextualChat, which
   * stranded AIAssistantPanel and its non-chat modes (contact-intelligence →
   * GmailSuggestionsPanel, company-intelligence, report-insights, gmail-sync,
   * processing, insights). No spec re-homes them: specs/001–011 and
   * docs/02-epics never mention these components; only _bmad-output stories
   * reference them, and none names a new mount site.
   *
   * DECISION — leave the surface unmounted AND undeleted, pin stays:
   *   - Do NOT delete: story 24-4 ("Gate Existing Premium Features",
   *     status ready-for-dev, AC3 + tasks 3.1/6.3) explicitly wraps the
   *     full-scan trigger inside GmailSuggestionsPanel (useGmailScan →
   *     GmailScanProgress) in <PremiumGate feature="gmail_full"> — deletion
   *     would invalidate a queued story.
   *   - Do NOT mount opportunistically: AIAssistantPanel is a page-aware
   *     fixed-right overlay (isOpen/currentPage/selectedData props, own
   *     width persistence via the aiAssistantPanelWidth setting) that would
   *     collide with AiChatSidebar (fixed right,
   *     personalflow:aiChatSidebarWidth); and mounting GmailSuggestionsPanel
   *     alone needs a product decision on WHERE (candidates, cheapest first:
   *     (a) a manual "Scan now" + GmailScanProgress affordance on the
   *     /suggestions inbox, which already owns the only live trigger;
   *     (b) the Settings Gmail integration card — IntegrationsPanel wires
   *     onTriggerImport only for macContacts today; (c) a ContactIntelligence
   *     tab on the contact detail page). 38-5's "do not refactor
   *     AIAssistantPanel" note plus 24-4's pending gate make any of these a
   *     story, not a drive-by fix.
   *
   * Un-fixme once a story mounts the panel (route/layout/settings surface) —
   * then port the onboarding happy-path mock set here and drive
   * gmail-scan-now-button → GmailScanProgress → createSuggestions payload
   * capture.
   */
  test.fixme('GmailSuggestionsPanel scan surface (scan-now button + progress UI + createSuggestions) has no reachable entry point', async () => {
    // Intentionally empty: there is no route, nav link, or settings action
    // that mounts GmailSuggestionsPanel, so no honest UI drive exists.
    // This fixme is the pin — it must stay failing-by-design until the
    // product regains an entry point for the panel.
  });
});
