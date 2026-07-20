# ADR-0026: CNChangeHistory as an additive Swift-subprocess RPC, not a new N-API addon

**Status:** Accepted
**Date:** 2026-07-13
**PR:** #629

## Context

The Apple connector needs native `CNChangeHistory` access so syncs can fetch a delta since a stored anchor instead of scanning the whole store. The story's acceptance criteria nominally preferred a purpose-built ObjC++ N-API addon (route A). Two constraints made that the higher-risk path:

- The build environment ships only Command Line Tools — no full Xcode/SDK, which an N-API/node-gyp build of an ObjC++ addon requires.
- The existing `native/mac/ContactsHelper` Swift subprocess (SPM-built, JSON-RPC over stdio) already builds cleanly and already crosses the ObjC-only `enumeratorForChangeHistoryFetchRequest:error:` selector via `performSelector`. Every AC2–AC8 behavior is identical regardless of which mechanism hosts it.

A further constraint: the live `handleGetChanges` RPC method is the wire contract `MacContactsChangeDetector` depends on today, keyed on **unified** contact ids (`shouldUnifyResults = true`). The new capability needs per-container source records (`shouldUnifyResults = false`), so it cannot reuse that method in place without silently changing identity for the production consumer.

## Decision

Extend the existing Swift subprocess (route B). Add `CNChangeHistory` as an **additive, side-by-side** RPC surface — new methods `getChangeHistory` / `watchChanges` / `unwatchChanges` with their own typed, per-container wire shape — leaving `handleGetChanges` byte-for-byte untouched. The Node-facing `AppleChangeHistoryBridge` interface plus a scriptable `MockAppleChangeHistoryBridge` are the verifiable contract that Story 53.5's real connector is a drop-in for. No N-API addon is introduced; the native pipeline (`rebuild-native.cjs`, entitlements, `NSContactsUsageDescription`) is unchanged because the SPM/Swift build was never part of it.

## Consequences

- The legacy unified-id scan and the new per-container change-history path coexist; convergence or retirement of the old scan is deferred to Stories 53.5/53.6. Two mechanisms means two code paths to reason about until then.
- The contract is provable without macOS hardware: mock unit tests plus a Swift-struct ↔ TS-type ↔ mock drift-backstop test gate the interface at `tsc` time. Real-Contacts runtime behavior (AC1 native build on CI, AC6 observer delivery, token expiry, per-container enumeration) is exercised only by a darwin harness that skips without TCC access and **fails** on capability regression — so those remain macOS-CI-gated and unverified in headless runs.
- Choosing Swift over an N-API addon keeps the native surface within the SPM build that already works here; if a future need forces a true in-process addon, this decision does not preclude it — the bridge interface is the stable seam.

## Alternatives considered

- **Route A — new ObjC++ N-API addon** (the AC's nominal preference): rejected as higher-risk here because it needs a full Xcode toolchain absent from this environment and would duplicate the Contacts.framework access the Swift helper already performs, for no behavioral gain.
- **Flip `shouldUnifyResults` on the existing `handleGetChanges` in place**: rejected — it would silently switch contact identity from unified to per-container for the live `MacContactsChangeDetector` consumer and break it, which is out of scope for this story.
