// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Contract-level e2e tests for the LinkedIn Chrome extension.
 *
 * Drives the real extension code paths (service worker, api-client) against
 * the real local HTTP server backed by an in-memory Knowledge Graph. Fixtures
 * replace linkedin.com entirely — we never leave 127.0.0.1.
 */
import { expect, test, FIXTURE_URLS } from './fixtures/extension.fixture';

/**
 * Run the extraction half of the capture flow from the service worker:
 *   1. Inject extractor.js into the fixture tab
 *   2. Read the extraction result
 *
 * This exercises voyager-interceptor.js (MAIN world) and extractor.js
 * (ISOLATED world) without touching the server.
 */
async function extractProfile(
  serviceWorker: import('@playwright/test').Worker,
  tabId: number
): Promise<any> {
  return serviceWorker.evaluate(async (tabId: number) => {
    const chromeApi = (globalThis as any).chrome;

    // Step 1a (mirrors service-worker.js handleExtraction): the shared
    // bundle is NOT a manifest content script — production's service worker
    // injects it into the default ISOLATED world immediately before the
    // extractor, so the test must do the same or extractor.js sees no
    // __pf_extract_profile_fields and returns an empty DOM capture.
    await chromeApi.scripting.executeScript({
      target: { tabId },
      files: ['content/_shared-extractor.bundle.js'],
    });
    // Step 1b: inject extractor
    await chromeApi.scripting.executeScript({
      target: { tabId },
      files: ['content/extractor.js'],
    });

    // Step 2: poll for result
    const readResults = await chromeApi.scripting.executeScript({
      target: { tabId },
      func: () =>
        new Promise((resolve) => {
          const maxWait = 6000;
          const interval = 200;
          let elapsed = 0;
          const w = window as any;
          const check = () => {
            if (w.__personalflow_extraction_result !== undefined) {
              const r = w.__personalflow_extraction_result;
              delete w.__personalflow_extraction_result;
              resolve(r);
            } else if (elapsed >= maxWait) {
              resolve({
                type: 'error',
                data: null,
                error: 'Extraction timed out',
              });
            } else {
              elapsed += interval;
              setTimeout(check, interval);
            }
          };
          check();
        }),
    });

    return (
      readResults[0]?.result ?? {
        type: 'error',
        data: null,
        error: 'no result',
      }
    );
  }, tabId);
}

/**
 * Drive the full "capture profile" flow from the service worker:
 *   1. Inject extractor.js into the fixture tab
 *   2. Read the extraction result
 *   3. Send the contact to the local server via api-client.sendContact
 *
 * This exercises the shared extractor bundle + extractor.js (both ISOLATED
 * world) and api-client.js end-to-end without depending on the popup UI.
 *
 * NOTE: the `__pf_fixture_voyager_fired` waits below are now only "the
 * fixture page has finished its inline script" barriers. They predate the
 * removal of `voyager-interceptor.js` (a MAIN-world script whose data the
 * ISOLATED-world extractor could never read, so it never contributed a
 * field). The fixture HTML still fires that request, so the waits still
 * resolve and remain valid settle points — they simply no longer imply
 * anything about which extraction path ran. Worth replacing with an
 * explicit DOM-ready barrier next time this spec is touched by someone who
 * can actually run the e2e suite.
 */
async function captureAndSend(
  serviceWorker: import('@playwright/test').Worker,
  tabId: number,
  duplicateHandling: 'check' | 'create_anyway' | 'skip' = 'check'
): Promise<{ extraction: any; sendResult: any }> {
  return serviceWorker.evaluate(
    async ({
      tabId,
      duplicateHandling,
    }: {
      tabId: number;
      duplicateHandling: string;
    }) => {
      const chromeApi = (globalThis as any).chrome;

      // Step 1a (mirrors service-worker.js handleExtraction): shared bundle
      // first — it is injected by the service worker in production, not by
      // the manifest.
      await chromeApi.scripting.executeScript({
        target: { tabId },
        files: ['content/_shared-extractor.bundle.js'],
      });
      // Step 1b: inject extractor
      await chromeApi.scripting.executeScript({
        target: { tabId },
        files: ['content/extractor.js'],
      });

      // Step 2: poll for result
      const readResults = await chromeApi.scripting.executeScript({
        target: { tabId },
        func: () =>
          new Promise((resolve) => {
            const maxWait = 6000;
            const interval = 200;
            let elapsed = 0;
            const w = window as any;
            const check = () => {
              if (w.__personalflow_extraction_result !== undefined) {
                const r = w.__personalflow_extraction_result;
                delete w.__personalflow_extraction_result;
                resolve(r);
              } else if (elapsed >= maxWait) {
                resolve({
                  type: 'error',
                  data: null,
                  error: 'Extraction timed out',
                });
              } else {
                elapsed += interval;
                setTimeout(check, interval);
              }
            };
            check();
          }),
      });

      const extraction = readResults[0]?.result ?? {
        type: 'error',
        data: null,
        error: 'no result',
      };
      if (extraction.type !== 'profile' || !extraction.data) {
        return { extraction, sendResult: null };
      }

      // Step 3: send via api-client (exposed on globalThis by the test build).
      // Mirror popup.readFormData() — drop empty-string fields so the server's
      // Zod url()/email() validators don't reject optional-but-empty values.
      const testApi = (globalThis as any).__pfTest;
      const payload: Record<string, any> = {};
      for (const [k, v] of Object.entries(extraction.data)) {
        if (v !== '' && v !== null && v !== undefined) payload[k] = v;
      }
      if (payload.email) {
        payload.emails = [payload.email];
        delete payload.email;
      }
      if (payload.phone) {
        payload.phones = [payload.phone];
        delete payload.phone;
      }
      // Story 57.1 — mirror the popup: tag the payload with the extractor's
      // extraction source so the server-side schema sees the wire field.
      if (extraction.meta?.extraction_source) {
        payload.extraction_source = extraction.meta.extraction_source;
      }
      const sendResult = await testApi.sendContact(payload, duplicateHandling);
      return { extraction, sendResult };
    },
    { tabId, duplicateHandling }
  );
}

test.describe('LinkedIn extension contract e2e', () => {
  test('captures a fresh profile end-to-end', async ({
    extensionContext,
    serviceWorker,
    harness,
  }) => {
    const page = await extensionContext.newPage();
    await page.goto(FIXTURE_URLS.primary);

    // Get the Chrome tab id for this page — needed by chrome.scripting.
    const tabId = await serviceWorker.evaluate(async (url: string) => {
      const chromeApi = (globalThis as any).chrome;
      const tabs = await chromeApi.tabs.query({});
      const match = tabs.find((t: any) => (t.url ?? '').startsWith(url));
      return match?.id ?? -1;
    }, FIXTURE_URLS.primary);
    expect(tabId).toBeGreaterThan(0);

    // Let the fixture page fire the Voyager fetch (the interceptor listens).
    await page.waitForFunction(
      () => (window as any).__pf_fixture_voyager_fired === true,
      {
        timeout: 5000,
      }
    );

    const { extraction, sendResult } = await captureAndSend(
      serviceWorker,
      tabId
    );

    expect(extraction.type).toBe('profile');
    expect(extraction.data.first_name).toBe('Ada');
    expect(extraction.data.last_name).toBe('Lovelace');

    // Story 57.1 — the extractor tags the capture with its source. The
    // interceptor writes __pf_voyager_data in the MAIN world while the
    // extractor runs ISOLATED, so this harness deterministically exercises
    // the DOM branch — the tag is exactly 'dom'. The payload sent to the
    // harness carries it (captureAndSend forwards it) and the server's
    // schema accepts it (an invalid value would 400 the send below).
    expect(extraction.meta?.extraction_source).toBe('dom');
    expect(typeof extraction.meta?.selectorFailure).toBe('boolean');

    expect(sendResult).toMatchObject({
      success: true,
      data: expect.objectContaining({ is_new: true }),
    });

    // Verify the KG actually received the Contact
    const matches = await harness.env.searchService.searchByName(
      'Ada Lovelace',
      'Contact'
    );
    expect(matches.data?.length ?? 0).toBeGreaterThan(0);
  });

  test('detects a duplicate on a second capture of the same person', async ({
    extensionContext,
    serviceWorker,
    harness,
  }) => {
    // First capture
    const page1 = await extensionContext.newPage();
    await page1.goto(FIXTURE_URLS.primary);
    const tabId1 = await serviceWorker.evaluate(async (url: string) => {
      const chromeApi = (globalThis as any).chrome;
      const tabs = await chromeApi.tabs.query({});
      const match = tabs.find((t: any) => (t.url ?? '').startsWith(url));
      return match?.id ?? -1;
    }, FIXTURE_URLS.primary);
    expect(tabId1).toBeGreaterThan(0);
    await page1.waitForFunction(
      () => (window as any).__pf_fixture_voyager_fired === true
    );
    const first = await captureAndSend(serviceWorker, tabId1);
    expect(first.sendResult?.data?.is_new).toBe(true);
    await page1.close();

    // Second capture — different URL, same name. Expect duplicates_found.
    const page2 = await extensionContext.newPage();
    await page2.goto(FIXTURE_URLS.second);
    const tabId2 = await serviceWorker.evaluate(async (url: string) => {
      const chromeApi = (globalThis as any).chrome;
      const tabs = await chromeApi.tabs.query({});
      const match = tabs.find((t: any) => (t.url ?? '').startsWith(url));
      return match?.id ?? -1;
    }, FIXTURE_URLS.second);
    expect(tabId2).toBeGreaterThan(0);
    await page2.waitForFunction(
      () => (window as any).__pf_fixture_voyager_fired === true
    );
    const second = await captureAndSend(serviceWorker, tabId2, 'check');

    expect(second.sendResult?.success).toBe(true);
    // Deterministic contract for a 'check' capture of a known person from a
    // DIFFERENT profile URL: the linkedin_url lookup misses (different slug),
    // routeSingleCapture then runs the dedup DRY-RUN, which finds the
    // existing "Ada Lovelace" by name and short-circuits as 'checked' —
    // nothing persisted. A 'check' capture can never auto-merge (the route
    // never sets auto_merge — see src/plugins/linkedin/server/
    // linkedinImportRouting.ts), so `was_merged` must not be true and the
    // match must surface in `duplicates_found`.
    expect(second.sendResult?.data?.is_new).toBe(false);
    expect(second.sendResult?.data?.was_merged).not.toBe(true);
    expect(
      second.sendResult?.data?.duplicates_found?.length ?? 0
    ).toBeGreaterThan(0);

    // And the dry-run really persisted nothing: still exactly one Ada.
    const matches = await harness.env.searchService.searchByName(
      'Ada Lovelace',
      'Contact'
    );
    expect(matches.data?.length ?? 0).toBe(1);
  });

  test('queues contacts when server is down and syncs when it returns', async ({
    extensionContext,
    serviceWorker,
    harness,
  }) => {
    // Bring the server down before we capture.
    await harness.stop();

    const page = await extensionContext.newPage();
    await page.goto(FIXTURE_URLS.primary);
    const tabId = await serviceWorker.evaluate(async (url: string) => {
      const chromeApi = (globalThis as any).chrome;
      const tabs = await chromeApi.tabs.query({});
      const match = tabs.find((t: any) => (t.url ?? '').startsWith(url));
      return match?.id ?? -1;
    }, FIXTURE_URLS.primary);
    await page.waitForFunction(
      () => (window as any).__pf_fixture_voyager_fired === true
    );

    const { sendResult } = await captureAndSend(serviceWorker, tabId);
    expect(sendResult?.queued).toBe(true);

    // Queue should have exactly 1 entry.
    const queueSize = await serviceWorker.evaluate(async () => {
      const api = (globalThis as any).__pfTest;
      const q = await api.getQueue();
      return q.length;
    });
    expect(queueSize).toBe(1);

    // Bring the server back up on the same port, then trigger sync.
    await harness.start();
    const synced = await serviceWorker.evaluate(async () => {
      const api = (globalThis as any).__pfTest;
      return api.syncQueue();
    });
    expect(synced.synced).toBeGreaterThanOrEqual(1);

    // KG should now contain the contact
    const matches = await harness.env.searchService.searchByName(
      'Ada Lovelace',
      'Contact'
    );
    expect(matches.data?.length ?? 0).toBeGreaterThan(0);
  });

  test('shows the queue-overflow banner in the popup and dismisses it', async ({
    extensionContext,
    serviceWorker,
    extensionId,
  }) => {
    // Driving a real 100+ item overflow through the UI is impractical here —
    // seed the overflow marker the way queueContacts() writes it (Story 57.1)
    // and assert the popup banner renders and dismisses from that state.
    await serviceWorker.evaluate(async () => {
      const chromeApi = (globalThis as any).chrome;
      await chromeApi.storage.local.set({
        pf_queue_overflow: {
          totalDropped: 7,
          lastDroppedCount: 7,
          lastOverflowAt: Date.now(),
        },
      });
    });

    const popup = await extensionContext.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup/popup.html`);

    const banner = popup.locator('#overflow-banner');
    await expect(banner).toBeVisible();
    await expect(popup.locator('#overflow-banner-text')).toContainText(
      '7 queued captures were dropped'
    );

    await popup.locator('#btn-overflow-dismiss').click();
    await expect(banner).toBeHidden();

    // Dismiss clears only the transient marker — overflow history survives
    // for the Story 57.2 diagnostics panel.
    const overflow = await popup.waitForFunction(async () => {
      const chromeApi = (window as any).chrome;
      const result = await chromeApi.storage.local.get('pf_queue_overflow');
      return result.pf_queue_overflow?.lastDroppedCount === 0
        ? result.pf_queue_overflow
        : null;
    });
    const overflowValue = (await overflow.jsonValue()) as {
      totalDropped: number;
      lastDroppedCount: number;
      lastOverflowAt: number | null;
    };
    expect(overflowValue.lastDroppedCount).toBe(0);
    expect(overflowValue.totalDropped).toBe(7);
    expect(overflowValue.lastOverflowAt).not.toBeNull();
    await popup.close();
  });

  test('rejects requests without the session token and accepts with it', async ({
    serviceWorker,
    harness,
  }) => {
    const port = harness.port;
    const token = harness.token;

    // Fetch from the service-worker (chrome-extension://) origin — CORS-safe.
    const results = await serviceWorker.evaluate(
      async ({ port, token }: { port: number; token: string }) => {
        const body = JSON.stringify({
          contact_data: {
            first_name: 'Grace',
            last_name: 'Hopper',
            linkedin_url: 'https://www.linkedin.com/in/grace-hopper/',
          },
          duplicate_handling: 'check',
        });

        const withoutToken = await fetch(
          `http://localhost:${port}/api/linkedin/contact`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body,
          }
        );
        const withWrongToken = await fetch(
          `http://localhost:${port}/api/linkedin/contact`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-PF-Token': 'bogus',
            },
            body,
          }
        );
        const withGoodToken = await fetch(
          `http://localhost:${port}/api/linkedin/contact`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-PF-Token': token,
            },
            body,
          }
        );

        return {
          without: withoutToken.status,
          wrong: withWrongToken.status,
          good: withGoodToken.status,
        };
      },
      { port, token }
    );

    expect(results.without).toBe(401);
    expect(results.wrong).toBe(401);
    expect(results.good).toBe(200);
  });

  test('updates an existing contact when the popup re-captures a known profile', async ({
    extensionContext,
    serviceWorker,
    harness,
  }) => {
    // --- Step 1: initial capture + save ---
    const page1 = await extensionContext.newPage();
    await page1.goto(FIXTURE_URLS.primary);
    const tabId1 = await serviceWorker.evaluate(async (url: string) => {
      const chromeApi = (globalThis as any).chrome;
      const tabs = await chromeApi.tabs.query({});
      const match = tabs.find((t: any) => (t.url ?? '').startsWith(url));
      return match?.id ?? -1;
    }, FIXTURE_URLS.primary);
    expect(tabId1).toBeGreaterThan(0);
    await page1.waitForFunction(
      () => (window as any).__pf_fixture_voyager_fired === true
    );
    const first = await captureAndSend(serviceWorker, tabId1);
    expect(first.sendResult?.data?.is_new).toBe(true);
    await page1.close();

    // --- Step 2: re-capture (real extraction) and look up by name ---
    const page2 = await extensionContext.newPage();
    await page2.goto(FIXTURE_URLS.primary);
    const tabId2 = await serviceWorker.evaluate(async (url: string) => {
      const chromeApi = (globalThis as any).chrome;
      const tabs = await chromeApi.tabs.query({});
      const match = tabs.find((t: any) => (t.url ?? '').startsWith(url));
      return match?.id ?? -1;
    }, FIXTURE_URLS.primary);
    expect(tabId2).toBeGreaterThan(0);
    await page2.waitForFunction(
      () => (window as any).__pf_fixture_voyager_fired === true
    );
    // The voyager flag fires from an early inline script — on a WARM service
    // worker the extractor injects fast enough to race the profile DOM
    // (selectorFailure + empty headline). Wait for the headline element the
    // extractor targets before injecting, as a human-timescale popup capture
    // would.
    await page2
      .getByText('Principal Software Engineer at Analytical Engines Inc.')
      .first()
      .waitFor({ timeout: 5000 });
    const recapture = await extractProfile(serviceWorker, tabId2);
    expect(recapture.type).toBe('profile');
    expect(recapture.data.first_name).toBe('Ada');
    // Deterministic: the fixture's only job-title source is the headline
    // "Principal Software Engineer at Analytical Engines Inc." (no voyager
    // jobTitle, no experience entry), split on " at " by the shared extractor.
    expect(recapture.data.job_title).toBe('Principal Software Engineer');

    const lookup = await serviceWorker.evaluate(async () => {
      const api = (globalThis as any).__pfTest;
      return api.lookupContact('Ada', 'Lovelace');
    });
    expect(lookup.found).toBe(true);
    expect(lookup.contact?.id).toBeTruthy();
    const contactId = lookup.contact.id;

    // --- Step 3: update driven by the re-extraction result ---
    // The payload is what the extension actually extracted on re-capture,
    // with job_title mutated the way a user edits the popup form before
    // saving — deriving the mutation from the extracted title keeps the
    // final assertion distinguishable from the value stored at first
    // capture (which came from the same fixture).
    const mutatedTitle = `${recapture.data.job_title} (promoted)`;
    const updated = await serviceWorker.evaluate(
      async ({
        id,
        data,
        jobTitle,
      }: {
        id: string;
        data: Record<string, any>;
        jobTitle: string;
      }) => {
        const api = (globalThis as any).__pfTest;
        return api.updateContact(id, {
          first_name: data.first_name,
          last_name: data.last_name,
          job_title: jobTitle,
          company: data.company,
        });
      },
      { id: contactId, data: recapture.data, jobTitle: mutatedTitle }
    );
    expect(updated.success).toBe(true);

    // --- Step 4: KG reflects the update ---
    const matches = await harness.env.searchService.searchByName(
      'Ada Lovelace',
      'Contact'
    );
    expect(matches.data?.length ?? 0).toBe(1);
    const contact = matches.data![0] as any;
    const props =
      typeof contact.properties === 'string'
        ? JSON.parse(contact.properties)
        : contact.properties;
    expect(props?.job_title).toBe(mutatedTitle);
  });
});
