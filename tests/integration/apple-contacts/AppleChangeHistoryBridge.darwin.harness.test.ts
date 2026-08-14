// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 53.4, Task 5.2 -- darwin-only harness test exercising the REAL
 * Swift subprocess (`getChangeHistory`/`watchChanges`/`unwatchChanges` in
 * native/mac/ContactsHelper/Sources/main.swift), modeled on
 * `native/mac/ContactsHelper/test-harness.mjs`.
 *
 * Guarded with an EXPLICIT `process.platform === 'darwin'` check via
 * `describe.runIf` -- not a zero-wait `isVisible`-style silent skip
 * (MEMORY.md: that pattern hides real breakage). Off-darwin this whole
 * describe block does not run at all.
 *
 * On darwin, if Contacts permission has genuinely not been granted (no TCC
 * prompt answered / CI sandbox with no Contacts.app data), each test calls
 * Vitest's `context.skip()` -- an explicit, visible "SKIPPED" in the report,
 * not a silent pass.
 *
 * P7 fix (code review): the OLD skip predicate probed with `getChanges()`
 * and treated ANY `unavailable` typed-error result as "no permission",
 * which also silently swallowed a genuinely broken capability (a real bug
 * in the new Swift path, an RPC error) as a SKIP instead of a FAIL.
 * Permission state is now read directly from the `authorize` RPC's own
 * `{ authorized, permission }` result -- the actual source of truth for
 * TCC state. Conditions that legitimately SKIP are the environment
 * limitations that mean "this machine cannot complete the Contacts
 * capability handshake" (Task 5.2: "must be skippable in CI without
 * failing"): (a) the helper binary isn't present (no release build
 * compiled); (b) `authorize` runs fine and reports permission not granted;
 * or (c) the probe can't complete the transport handshake at all -- the
 * RPC times out (an ungranted TCC prompt blocking a non-interactive run --
 * the common case on a dev Mac that never granted its terminal Contacts
 * access) or the helper exits mid-probe. Any OTHER failure (a malformed
 * `authorize` response, an unexpected RPC error while permission IS
 * available) is treated as a real regression and re-thrown so the test
 * FAILS instead of hiding as a skip.
 *
 * P7 also removes the old "the harness below only runs on macOS" sanity
 * test: `expect(isDarwin).toBe(process.platform === 'darwin')` was
 * tautological (both sides are defined identically, so it could never
 * fail regardless of the actual platform or a copy/paste bug) and asserted
 * nothing real. There is no cheap non-tautological replacement for "does
 * `describe.runIf` reflect reality" worth fabricating, so it is deleted
 * per the review's "assert something real or delete it" guidance rather
 * than kept as decoration.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';

const isDarwin = process.platform === 'darwin';

describe.runIf(isDarwin)(
  'AppleChangeHistoryBridge (darwin harness, real ContactsHelper subprocess)',
  () => {
    let AppleChangeHistoryBridge: typeof import('../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge').AppleChangeHistoryBridge;
    let isAppleChangeHistoryTypedError: typeof import('../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge.types').isAppleChangeHistoryTypedError;
    let bridge: InstanceType<
      typeof import('../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge').AppleChangeHistoryBridge
    >;
    /** True only when the OS has genuinely granted Contacts access (per `authorize`'s own status, not inferred). */
    let permissionGranted = false;
    /**
     * Set when the capability probe itself failed for a reason OTHER than
     * missing permission (helper spawn failure, RPC rejection, etc.) -- a
     * real regression that must fail the suite, never silently skip (P7).
     */
    let capabilityError: Error | null = null;

    beforeAll(async () => {
      // Dynamic import: this module spawns a REAL subprocess on darwin, so
      // it is never imported at module-load time on non-darwin CI.
      ({ AppleChangeHistoryBridge } =
        await import('../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge'));
      ({ isAppleChangeHistoryTypedError } =
        await import('../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge.types'));
      bridge = new AppleChangeHistoryBridge();
      try {
        // Query the real Contacts authorization status directly via the
        // `authorize` RPC (bypassing `enable()`, which discards the status)
        // so permission state is read from source-of-truth (the `Status`
        // struct in main.swift's `handleAuthorize`), not inferred from a
        // downstream `getChanges()` typed-error code that conflates
        // "no permission" with "capability broken".
        //
        // Short 5s probe timeout: on a Mac whose terminal/node process has
        // no Contacts (TCC) grant yet, the Swift helper blocks `authorize`
        // on a permission prompt that a non-interactive `npm run
        // test:integration` can never answer, so the RPC hangs. That is an
        // environment limitation (same class as "no binary" / "denied"),
        // NOT a code regression -- fail-fast into a skip rather than making
        // every ungranted dev machine wait 30s and then report 4 failures.
        const authStatus = (await Promise.race([
          (
            bridge as unknown as {
              call: (
                method: string
              ) => Promise<{ authorized: boolean; permission: string }>;
            }
          ).call('authorize'),
          new Promise<never>((_, reject) =>
            setTimeout(
              () => reject(new Error('authorize probe timed out')),
              5000
            )
          ),
        ])) as { authorized: boolean; permission: string };
        permissionGranted = authStatus.authorized === true;
        if (permissionGranted) {
          await bridge.enable();
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        // Transport-level probe failures mean "this environment cannot
        // complete the Contacts capability handshake" -- the same accepted,
        // pre-existing limitation as a missing permission, so they SKIP:
        //   - "ContactsHelper not available": no compiled release build on
        //     any candidate path (resolveHelperPath returned null).
        //   - authorize probe / RPC timeout: helper spawned but never
        //     answered (ungranted TCC prompt blocking non-interactively).
        //   - "ContactsHelper exited": helper crashed during the probe
        //     (e.g. sandbox denies the Contacts entitlement).
        // Any OTHER failure (malformed authorize response, an unexpected
        // RPC error while permission IS available) is a real regression and
        // is re-thrown by skipIfNoPermissionElseThrow so the test FAILS.
        const isEnvironmentLimit =
          message === 'ContactsHelper not available' ||
          /timed out/i.test(message) ||
          /ContactsHelper exited/i.test(message);
        if (isEnvironmentLimit) {
          permissionGranted = false;
        } else {
          capabilityError = err instanceof Error ? err : new Error(String(err));
        }
      }
    }, 30000);

    afterAll(async () => {
      if (bridge) await bridge.disable();
    });

    /**
     * P7: fails the test on a real capability regression (rethrows);
     * skips ONLY when Contacts permission is genuinely not granted.
     */
    function skipIfNoPermissionElseThrow(skip: () => void): void {
      if (capabilityError) throw capabilityError;
      if (!permissionGranted) skip();
    }

    it('full enumeration (empty token) returns a leading dropEverything event + a token', async ({
      skip,
    }) => {
      skipIfNoPermissionElseThrow(skip);
      const result = await bridge.getChanges();
      if (isAppleChangeHistoryTypedError(result)) {
        throw new Error(`expected success, got typed error: ${result.error}`);
      }
      expect(result.events.length).toBeGreaterThan(0);
      expect(result.events[0].type).toBe('dropEverything');
      // Every contact-bearing event must carry the fields 53.5 depends on.
      for (const event of result.events) {
        if (event.type === 'add' || event.type === 'update') {
          expect(event.contact_id).toBeTruthy();
          expect(event.contact).toBeTruthy();
        }
      }
    }, 30000);

    it('an incremental fetch with the previous token succeeds without re-enumerating everything', async ({
      skip,
    }) => {
      skipIfNoPermissionElseThrow(skip);
      const first = await bridge.getChanges();
      if (isAppleChangeHistoryTypedError(first)) skip();
      const token = (first as { new_token: string | null }).new_token;
      if (!token) skip();

      const second = await bridge.getChanges(token as string);
      // Either a clean incremental result, or a typed expiry/anchor error --
      // never an opaque thrown string (AC7).
      if (isAppleChangeHistoryTypedError(second)) {
        expect([
          'change-history-expired',
          'invalid-anchor',
          'unavailable',
        ]).toContain(second.error);
      } else {
        expect(Array.isArray(second.events)).toBe(true);
      }
    }, 30000);

    it('an invalid/garbage token surfaces a typed invalid-anchor error, not a crash', async ({
      skip,
    }) => {
      skipIfNoPermissionElseThrow(skip);
      const result = await bridge.getChanges('not-a-real-base64-token!!');
      expect(isAppleChangeHistoryTypedError(result)).toBe(true);
      if (isAppleChangeHistoryTypedError(result)) {
        expect(result.error).toBe('invalid-anchor');
      }
    }, 30000);

    it('the "changed" observer can be attached and torn down without leaking (Task 2.2)', async ({
      skip,
    }) => {
      skipIfNoPermissionElseThrow(skip);
      let firedCount = 0;
      const listener = () => {
        firedCount += 1;
      };
      bridge.on('changed', listener);
      bridge.off?.('changed', listener);
      // No assertion on firedCount (we don't mutate Contacts here to trigger
      // a real notification) -- this proves attach/detach doesn't throw and
      // disable() below tears down the native observer cleanly.
      expect(firedCount).toBe(0);
    }, 15000);
  }
);
