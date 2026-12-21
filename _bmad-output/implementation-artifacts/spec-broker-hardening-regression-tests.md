---
title: 'Cover macOS Broker Hardening Regressions'
type: 'bugfix'
created: '2026-09-11'
status: 'done'
route: 'one-shot'
---

# Cover macOS Broker Hardening Regressions

## Intent

**Problem:** Recent broker hardening changed retry and connection behavior without updating its tests, while frame-size enforcement lacked direct boundary and socket-level coverage.

**Approach:** Align tests with fail-closed mutation retries and single-client acceptance, then cover bounded frame buffering and oversized socket rejection through a configurable limit that preserves the production default.

## Suggested Review Order

**Frame-size enforcement**

- Injects a test limit while preserving the one-mebibyte production default.
  [`SocketServer.swift:54`](../../src/macos/personalflow-broker/Sources/SocketServer.swift#L54)

- Proves bounded memory, prior-frame preservation, rejection response, and disconnect.
  [`SocketServerTests.swift:285`](../../src/macos/personalflow-broker/Tests/SocketServerTests.swift#L285)

**Retry safety**

- Covers timeout and connection-loss rejection plus idempotent replay preservation.
  [`ElectronBridgeTests.swift:137`](../../src/macos/personalflow-broker/Tests/ElectronBridgeTests.swift#L137)

**Connection policy**

- Distinguishes peer closure from timeout for deterministic refusal assertions.
  [`TestSupport.swift:175`](../../src/macos/personalflow-broker/Tests/TestSupport.swift#L175)

- Proves second-client refusal, active-client continuity, and slot release.
  [`SocketServerTests.swift:339`](../../src/macos/personalflow-broker/Tests/SocketServerTests.swift#L339)
