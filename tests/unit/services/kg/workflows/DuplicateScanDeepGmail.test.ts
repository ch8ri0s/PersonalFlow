// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 5.14: Unit tests for the deep-scan helper.
 *
 * Tests `maybeRunDeepGmailScan` directly — the helper is a pure function
 * over a `DeepScanDeps` bag, which makes it the easiest seam to verify the
 * AC contract without spinning up the full DuplicateScanService.
 *
 * AC coverage:
 *   AC2/AC3/AC4 — flag set + connected Gmail integration triggers the full
 *                 scan and awaits terminal status before resolving.
 *   AC5         — startScan failure is swallowed; flag still cleared.
 *   AC6         — every terminal status (completed/error/cancelled) clears
 *                 the pending flag and writes completed_at.
 *   AC7         — flag absent → no Gmail scan, no settings writes.
 *   AC8         — flag set BUT no connected Gmail integration → flag cleared
 *                 and dedup proceeds.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  maybeRunDeepGmailScan,
  GMAIL_DEEP_SCAN_PENDING_KEY,
  GMAIL_DEEP_SCAN_COMPLETED_AT_KEY,
  type DeepScanDeps,
  type GmailScanServiceLike,
} from '../../../../../src/services/kg/workflows/DuplicateScanDeepGmail';

// Story 89.1: the suites below pin the deep scan with the AD-31 list
// inactive; the 'Gmail hidden' suite switches it on.
vi.mock('../../../../../src/shared/hiddenSources', async (importOriginal) =>
  (await import('../../../../helpers/hiddenSourcesMock')).mockHiddenSources(
    importOriginal
  )
);
import {
  setHiddenSources,
  resetHiddenSources,
} from '../../../../helpers/hiddenSourcesMock';

// Silence the helper's `logger.info / logger.warn` calls during the test run.
// The helper logs at warn for every error path; we don't assert on log lines.
vi.mock('../../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));

interface ProgressCallback {
  (progress: { status: string }): void;
}

/**
 * Wait until the helper has subscribed via `onProgress`. The helper is async
 * (it awaits getSetting + queryEntities + startScan), so we can't assume the
 * subscription has happened after a single microtask flush. Poll up to N
 * iterations of `Promise.resolve()` — each resolved promise yields one
 * microtask checkpoint to the helper.
 */
async function waitForSubscription(
  captured: ProgressCallback[],
  maxTicks = 20
): Promise<void> {
  for (let i = 0; i < maxTicks; i++) {
    if (captured.length > 0) return;
    await Promise.resolve();
  }
  throw new Error(
    `Helper did not subscribe to onProgress within ${maxTicks} microtasks`
  );
}

interface TestDeps {
  deps: DeepScanDeps;
  settingsService: {
    getSetting: ReturnType<typeof vi.fn>;
    setSetting: ReturnType<typeof vi.fn>;
    deleteSetting: ReturnType<typeof vi.fn>;
  };
  entityService: {
    queryEntities: ReturnType<typeof vi.fn>;
  };
  gmailScanService: {
    startScan: ReturnType<typeof vi.fn>;
    onProgress: ReturnType<typeof vi.fn>;
  };
  capturedProgressCallbacks: ProgressCallback[];
}

/**
 * Build a fresh set of mock deps. Defaults:
 *  - flag value: 'true'
 *  - one connected Gmail integration
 *  - startScan resolves successfully
 *  - onProgress captures all subscribers into `capturedProgressCallbacks`
 *
 * Override individual mocks per test as needed.
 */
function buildDeps(
  overrides: {
    flagValue?: unknown;
    flagSuccess?: boolean;
    integrations?: Array<{ id: string }>;
    integrationSuccess?: boolean;
    startScanResult?: { success: boolean; error?: string };
    gmailScanService?: GmailScanServiceLike | null;
  } = {}
): TestDeps {
  const capturedProgressCallbacks: ProgressCallback[] = [];

  const settingsService = {
    getSetting: vi.fn().mockResolvedValue({
      success: overrides.flagSuccess ?? true,
      data: overrides.flagValue === undefined ? 'true' : overrides.flagValue,
    }),
    setSetting: vi.fn().mockResolvedValue({ success: true }),
    deleteSetting: vi.fn().mockResolvedValue({ success: true }),
  };

  const entityService = {
    queryEntities: vi.fn().mockResolvedValue({
      success: overrides.integrationSuccess ?? true,
      data: { entities: overrides.integrations ?? [{ id: 'gmail-int-1' }] },
    }),
  };

  const gmailScanService = {
    startScan: vi
      .fn()
      .mockResolvedValue(overrides.startScanResult ?? { success: true }),
    onProgress: vi.fn((cb: ProgressCallback) => {
      capturedProgressCallbacks.push(cb);
    }),
  };

  // Allow tests to inject `null` for the gmail scan service to exercise the
  // "plugin not loaded" branch.
  const getGmailScanService = (): GmailScanServiceLike | null =>
    overrides.gmailScanService === undefined
      ? gmailScanService
      : overrides.gmailScanService;

  const deps: DeepScanDeps = {
    settingsService,
    entityService,
    getGmailScanService,
  };

  return {
    deps,
    settingsService,
    entityService,
    gmailScanService,
    capturedProgressCallbacks,
  };
}

describe('maybeRunDeepGmailScan', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setHiddenSources([]);
  });

  describe('Story 89.1 — Gmail is a hidden source (AD-31)', () => {
    beforeEach(() => {
      resetHiddenSources();
    });

    it('starts no scan and leaves the pending flag untouched', async () => {
      const { deps, settingsService, entityService, gmailScanService } =
        buildDeps();

      await maybeRunDeepGmailScan(deps);

      expect(gmailScanService.startScan).not.toHaveBeenCalled();
      expect(entityService.queryEntities).not.toHaveBeenCalled();
      expect(settingsService.getSetting).not.toHaveBeenCalled();
      expect(settingsService.setSetting).not.toHaveBeenCalled();
      expect(settingsService.deleteSetting).not.toHaveBeenCalled();
    });
  });

  describe('AC7 — flag absent → no behaviour change', () => {
    it('is a no-op when deps are null', async () => {
      // Calling with null must not throw and must resolve.
      await expect(maybeRunDeepGmailScan(null)).resolves.toBeUndefined();
    });

    it('does nothing when getSetting returns null data', async () => {
      const { deps, settingsService, entityService, gmailScanService } =
        buildDeps({ flagValue: null });

      await maybeRunDeepGmailScan(deps);

      expect(settingsService.getSetting).toHaveBeenCalledWith(
        GMAIL_DEEP_SCAN_PENDING_KEY
      );
      expect(entityService.queryEntities).not.toHaveBeenCalled();
      expect(gmailScanService.startScan).not.toHaveBeenCalled();
      expect(settingsService.setSetting).not.toHaveBeenCalled();
      expect(settingsService.deleteSetting).not.toHaveBeenCalled();
    });

    it('does nothing when getSetting returns an unrelated string value', async () => {
      const { deps, settingsService, gmailScanService } = buildDeps({
        flagValue: 'false',
      });

      await maybeRunDeepGmailScan(deps);

      expect(gmailScanService.startScan).not.toHaveBeenCalled();
      expect(settingsService.setSetting).not.toHaveBeenCalled();
      expect(settingsService.deleteSetting).not.toHaveBeenCalled();
    });

    it('does nothing when getSetting fails (success: false)', async () => {
      const { deps, settingsService, gmailScanService } = buildDeps({
        flagSuccess: false,
        flagValue: undefined,
      });

      await maybeRunDeepGmailScan(deps);

      expect(gmailScanService.startScan).not.toHaveBeenCalled();
      expect(settingsService.deleteSetting).not.toHaveBeenCalled();
      expect(settingsService.setSetting).not.toHaveBeenCalled();
    });

    it('does nothing when getSetting throws', async () => {
      const { deps, settingsService, gmailScanService } = buildDeps();
      settingsService.getSetting.mockRejectedValueOnce(
        new Error('settings fetch failed')
      );

      await maybeRunDeepGmailScan(deps);

      expect(gmailScanService.startScan).not.toHaveBeenCalled();
      expect(settingsService.deleteSetting).not.toHaveBeenCalled();
      expect(settingsService.setSetting).not.toHaveBeenCalled();
    });

    it('treats boolean true as flag-set (legacy write path)', async () => {
      const { deps, gmailScanService, capturedProgressCallbacks } = buildDeps({
        flagValue: true,
      });

      const promise = maybeRunDeepGmailScan(deps);
      // Drive completion so the promise settles.
      await waitForSubscription(capturedProgressCallbacks);
      capturedProgressCallbacks[0]({ status: 'completed' });
      await promise;

      expect(gmailScanService.startScan).toHaveBeenCalledWith({
        incremental: false,
      });
    });
  });

  describe('AC2/AC3/AC4 — flag set + connected Gmail → run deep scan', () => {
    it('starts a non-incremental scan, awaits completed, then clears flag and writes completed_at', async () => {
      const {
        deps,
        settingsService,
        entityService,
        gmailScanService,
        capturedProgressCallbacks,
      } = buildDeps();

      const promise = maybeRunDeepGmailScan(deps);

      // Yield so the helper has a chance to subscribe + dispatch startScan.
      await waitForSubscription(capturedProgressCallbacks);

      expect(entityService.queryEntities).toHaveBeenCalledWith({
        type: 'Integration',
        properties: { provider: 'gmail', status: 'connected' },
      });
      expect(gmailScanService.onProgress).toHaveBeenCalledTimes(1);
      expect(gmailScanService.startScan).toHaveBeenCalledWith({
        incremental: false,
      });

      // Drive the terminal event.
      capturedProgressCallbacks[0]({ status: 'completed' });
      await promise;

      // AC6: flag cleared.
      expect(settingsService.deleteSetting).toHaveBeenCalledWith(
        GMAIL_DEEP_SCAN_PENDING_KEY
      );
      // AC9: completed_at written as ISO timestamp.
      expect(settingsService.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: GMAIL_DEEP_SCAN_COMPLETED_AT_KEY,
          value: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/),
        })
      );
    });
  });

  describe('AC8 — flag set, no connected Gmail integration', () => {
    it('does NOT call startScan; clears flag and sets completed_at', async () => {
      const { deps, settingsService, entityService, gmailScanService } =
        buildDeps({ integrations: [] });

      await maybeRunDeepGmailScan(deps);

      expect(entityService.queryEntities).toHaveBeenCalledTimes(1);
      expect(gmailScanService.startScan).not.toHaveBeenCalled();
      expect(gmailScanService.onProgress).not.toHaveBeenCalled();

      expect(settingsService.deleteSetting).toHaveBeenCalledWith(
        GMAIL_DEEP_SCAN_PENDING_KEY
      );
      expect(settingsService.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: GMAIL_DEEP_SCAN_COMPLETED_AT_KEY,
        })
      );
    });

    it('treats integration query failure as "no integration" and still clears flag', async () => {
      const { deps, settingsService, gmailScanService } = buildDeps({
        integrationSuccess: false,
      });

      await maybeRunDeepGmailScan(deps);

      expect(gmailScanService.startScan).not.toHaveBeenCalled();
      expect(settingsService.deleteSetting).toHaveBeenCalledWith(
        GMAIL_DEEP_SCAN_PENDING_KEY
      );
      expect(settingsService.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: GMAIL_DEEP_SCAN_COMPLETED_AT_KEY,
        })
      );
    });

    it('treats integration query that throws as "no integration"', async () => {
      const { deps, entityService, settingsService, gmailScanService } =
        buildDeps();
      entityService.queryEntities.mockRejectedValueOnce(
        new Error('db unavailable')
      );

      await maybeRunDeepGmailScan(deps);

      expect(gmailScanService.startScan).not.toHaveBeenCalled();
      expect(settingsService.deleteSetting).toHaveBeenCalledWith(
        GMAIL_DEEP_SCAN_PENDING_KEY
      );
    });
  });

  describe('AC5 — startScan failure is non-fatal', () => {
    it('clears the flag when startScan returns { success: false } and does not hang', async () => {
      const { deps, settingsService, gmailScanService } = buildDeps({
        startScanResult: { success: false, error: 'auth-required' },
      });

      // No need to drive onProgress — startScan failure path settles the
      // promise itself. If the helper hung, the test timeout would fire.
      await maybeRunDeepGmailScan(deps);

      expect(gmailScanService.startScan).toHaveBeenCalledWith({
        incremental: false,
      });
      expect(settingsService.deleteSetting).toHaveBeenCalledWith(
        GMAIL_DEEP_SCAN_PENDING_KEY
      );
      expect(settingsService.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: GMAIL_DEEP_SCAN_COMPLETED_AT_KEY,
        })
      );
    });

    it('clears the flag when startScan rejects', async () => {
      const { deps, settingsService, gmailScanService } = buildDeps();
      gmailScanService.startScan.mockRejectedValueOnce(
        new Error('network exploded')
      );

      await maybeRunDeepGmailScan(deps);

      expect(settingsService.deleteSetting).toHaveBeenCalledWith(
        GMAIL_DEEP_SCAN_PENDING_KEY
      );
      expect(settingsService.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: GMAIL_DEEP_SCAN_COMPLETED_AT_KEY,
        })
      );
    });

    it('clears the flag when GmailScanService is unavailable (plugin not loaded)', async () => {
      // Simulate `getGmailScanService()` returning null.
      const { deps, settingsService } = buildDeps({
        gmailScanService: null,
      });

      await maybeRunDeepGmailScan(deps);

      expect(settingsService.deleteSetting).toHaveBeenCalledWith(
        GMAIL_DEEP_SCAN_PENDING_KEY
      );
      expect(settingsService.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: GMAIL_DEEP_SCAN_COMPLETED_AT_KEY,
        })
      );
    });
  });

  describe('AC6 — every terminal onProgress status clears the flag', () => {
    it.each(['completed', 'error', 'cancelled'])(
      'clears the flag when onProgress emits %s',
      async (status) => {
        const { deps, settingsService, capturedProgressCallbacks } =
          buildDeps();

        const promise = maybeRunDeepGmailScan(deps);
        await waitForSubscription(capturedProgressCallbacks);

        capturedProgressCallbacks[0]({ status });
        await promise;

        expect(settingsService.deleteSetting).toHaveBeenCalledWith(
          GMAIL_DEEP_SCAN_PENDING_KEY
        );
        expect(settingsService.setSetting).toHaveBeenCalledWith(
          expect.objectContaining({
            key: GMAIL_DEEP_SCAN_COMPLETED_AT_KEY,
          })
        );
      }
    );

    it('ignores non-terminal onProgress events but settles on a later terminal one', async () => {
      const { deps, settingsService, capturedProgressCallbacks } = buildDeps();

      const promise = maybeRunDeepGmailScan(deps);
      await waitForSubscription(capturedProgressCallbacks);

      const cb = capturedProgressCallbacks[0];
      // Non-terminal events should NOT settle the helper.
      cb({ status: 'in_progress' });
      cb({ status: 'fetching' });
      // Helper still pending — flag must not yet be cleared.
      expect(settingsService.deleteSetting).not.toHaveBeenCalled();

      cb({ status: 'completed' });
      await promise;

      expect(settingsService.deleteSetting).toHaveBeenCalledWith(
        GMAIL_DEEP_SCAN_PENDING_KEY
      );
    });

    it('only settles once even if multiple terminal events arrive', async () => {
      const { deps, settingsService, capturedProgressCallbacks } = buildDeps();

      const promise = maybeRunDeepGmailScan(deps);
      await waitForSubscription(capturedProgressCallbacks);

      const cb = capturedProgressCallbacks[0];
      cb({ status: 'completed' });
      cb({ status: 'error' });
      cb({ status: 'cancelled' });
      await promise;

      // Flag clear + completed_at write should happen exactly once apiece.
      expect(settingsService.deleteSetting).toHaveBeenCalledTimes(1);
      expect(
        settingsService.setSetting.mock.calls.filter(
          ([arg]) => arg.key === GMAIL_DEEP_SCAN_COMPLETED_AT_KEY
        )
      ).toHaveLength(1);
    });
  });

  describe('clearDeepScanFlags resilience', () => {
    it('still attempts setSetting when deleteSetting throws', async () => {
      const { deps, settingsService, capturedProgressCallbacks } = buildDeps();
      settingsService.deleteSetting.mockRejectedValueOnce(
        new Error('write failed')
      );

      const promise = maybeRunDeepGmailScan(deps);
      await waitForSubscription(capturedProgressCallbacks);

      capturedProgressCallbacks[0]({ status: 'completed' });
      await promise;

      // Even though delete threw, we still wrote the completed_at marker so
      // re-onboarding can detect "already ran" (AC9).
      expect(settingsService.setSetting).toHaveBeenCalledWith(
        expect.objectContaining({
          key: GMAIL_DEEP_SCAN_COMPLETED_AT_KEY,
        })
      );
    });

    it('does not throw when setSetting throws', async () => {
      const { deps, settingsService, capturedProgressCallbacks } = buildDeps();
      settingsService.setSetting.mockRejectedValueOnce(
        new Error('write failed')
      );

      const promise = maybeRunDeepGmailScan(deps);
      await waitForSubscription(capturedProgressCallbacks);

      capturedProgressCallbacks[0]({ status: 'completed' });

      await expect(promise).resolves.toBeUndefined();
    });
  });
});
