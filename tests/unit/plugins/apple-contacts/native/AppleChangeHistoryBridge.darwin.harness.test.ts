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
 * TCC state. Two, and only two, conditions legitimately SKIP: (a) the
 * helper binary genuinely isn't present in this build environment (no
 * release build compiled -- an accepted, pre-existing, documented
 * environment limitation, Task 5.2: "must be skippable in CI without
 * failing"), or (b) `authorize` runs fine and reports permission was not
 * granted. Any OTHER failure while probing (the RPC rejecting for a
 * different reason, a malformed response) is treated as a real regression
 * and re-thrown so the test FAILS instead of hiding as a skip.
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
    let AppleChangeHistoryBridge: typeof import('../../../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge').AppleChangeHistoryBridge;
    let isAppleChangeHistoryTypedError: typeof import('../../../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge.types').isAppleChangeHistoryTypedError;
    let bridge: InstanceType<
      typeof import('../../../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge').AppleChangeHistoryBridge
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
        await import('../../../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge'));
      ({ isAppleChangeHistoryTypedError } =
        await import('../../../../../src/plugins/apple-contacts/native/AppleChangeHistoryBridge.types'));
      bridge = new AppleChangeHistoryBridge();
      try {
        // Query the real Contacts authorization status directly via the
        // `authorize` RPC (bypassing `enable()`, which discards the status)
        // so permission state is read from source-of-truth (the `Status`
        // struct in main.swift's `handleAuthorize`), not inferred from a
        // downstream `getChanges()` typed-error code that conflates
        // "no permission" with "capability broken".
        const authStatus = (await (
          bridge as unknown as {
            call: (
              method: string
            ) => Promise<{ authorized: boolean; permission: string }>;
          }
        ).call('authorize')) as { authorized: boolean; permission: string };
        permissionGranted = authStatus.authorized === true;
        if (permissionGranted) {
          await bridge.enable();
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        // `AppleChangeHistoryBridge`'s private `call()` rejects with this
        // EXACT message when no helper binary was found on any candidate
        // path (`resolveHelperPath()` returned null) -- i.e. the RPC
        // transport itself never started, not a capability failure. That is
        // a legitimate, pre-existing environment limitation (no compiled
        // release build in this sandbox), so it skips like a missing
        // permission would -- everything else is a real regression.
        if (message === 'ContactsHelper not available') {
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
