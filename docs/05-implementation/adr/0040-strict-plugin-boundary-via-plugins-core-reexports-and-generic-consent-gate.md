# ADR-0040: New plugins take a strict boundary, reaching the connector contract and consent gating only through `src/plugins/core`

**Status:** Accepted
**Date:** 2026-10-06
**PR:** #918

## Context

Story 54.1 adds the Outlook (Microsoft 365) plugin. The existing plugin boundary is loose. ESLint blocks only absolute-path imports of `src/services/**` / `src/repositories/**`, it allows type imports, and around 100 relative imports already cross the line. Gmail, for example, imports the connector types and builds its consent gate (`createGmailConsentGate`) from `src/services/kg/privacy/consentInterlock` directly.

The owner chose a strict boundary for Outlook: no `src/services` or `src/repositories` import at all, type-only imports included. Two pieces of host contract stood in the way:

1. The `IDataConnector` contract (`ConnectorConfig`, `SyncResult`, `ContactData`, and the rest) lives in `src/services/kg/integrations/connectors/types`.
2. Epic 62 activation consent (ADR-0038) existed only as a per-plugin copy of the gate around `classifyConsentAccess`. Copying it a third time into Outlook would break the "one predicate, never copied" rule. Importing it would break the boundary.

The shared OAuth loopback server raised a third issue. It is one host-wide slot, and a plugin had no sanctioned way to stop it after its own flow ended.

## Decision

- **`src/plugins/core` is the only bridge.** `core/types.ts` re-exports the `IDataConnector` contract type-only, and `core/index.ts` exposes it. A strict-boundary plugin implements `IDataConnector` without naming any `src/services` path.
- **One generic activation-consent gate.** `createActivationConsentGate(integrationType, { consentService, settingsService }, displayName)` in `src/plugins/core/activationConsent.ts` is the gate algorithm from ADR-0038, parameterised by `integration_type`:
  - consent record and backfill seal are re-read on every call;
  - the seal is read as three states;
  - the seal is re-checked at the allow edge;
  - every read failure fails closed as `CONSENT_UNAVAILABLE`.
  Its only runtime import is the zero-dependency `consentInterlock`. A plugin consults the gate on start, on the OAuth callback, and on every token use.
- **The boundary is enforced by a test, not only by lint.** `tests/unit/plugins/outlook/outlook-boundary.test.ts` fails on any `src/services` or `src/repositories` import from `src/plugins/outlook/**`.
- **`OAuthAccess.stopLoopbackServer()` joins the plugin contract.** Only a flow that started the server may call it, and only within the host's auto-stop window. Stopping a server another plugin's flow started would kill that flow's in-flight OAuth.
  - The window (`LOOPBACK_SERVER_TIMEOUT_MS`, 5 minutes) and the busy error (`LOOPBACK_BUSY_MESSAGE`) live in `src/shared/oauthLoopback.ts`. The host and Outlook both import them, and a host test pins the default auto-stop to that constant.
  - The rule binds every flow, not just plugins that hold an `OAuthAccess`. Gmail's start-failure path now also stops only a server it started (2026-10-09 code review). Before that fix, a Gmail busy error stopped Outlook's server, and Outlook could then stop Gmail's.
- **Channel namespace `outlook:*`.** `outlook:startOAuth`, `outlook:getStatus` and `outlook:disconnect` are new channels, plus the `outlook:oauth:completed` event, which the renderer bridges at the app root.

## Consequences

- New plugins should take the Outlook shape: host types and the consent gate come from `src/plugins/core`, plus a per-plugin boundary test. The loose ESLint rule stays as it is for existing plugins.
- `createGmailConsentGate` and `appleConsentGate` now duplicate the generic gate. Moving them onto `createActivationConsentGate` is follow-up work, and any change to the gate algorithm has to land in all three copies until then.
- `src/plugins/core/types.ts` grows a type-only dependency on the connector types. Changing the `IDataConnector` contract now changes the plugin contract. `types-purity.test.ts` rejects any value re-export (`export { X } from`, `export * from`), because the Outlook boundary test trusts everything under `src/plugins/core`.
- The Outlook plugin is not registered, and its Settings card is hidden, when `MICROSOFT_CLIENT_ID` is unset. Registration at boot is not yet pinned by a test (DW-3). The app-root completion bridges are: `tests/unit/renderer/App.oauthCompletionBridges.test.tsx`.
- Reconnect semantics changed after #918 (#921, #922). Reconnecting a `connected` account leaves it `connected`, with its previous grant in the keychain, through any denial or failure. Disconnect cancels in-flight attempts and the loopback server they started.

## Alternatives considered

- **Use the loose boundary, like Gmail.** Rejected by the owner, because it keeps plugins coupled to service internals.
- **Copy the Gmail consent gate into Outlook.** Rejected: a third copy of the policy wrapper would drift (ADR-0038).
- **Inject a prebuilt gate through `PluginContext`.** Not chosen. A factory in `plugins/core` keeps `PluginContext` unchanged and lets each plugin bind its own `integration_type`.
