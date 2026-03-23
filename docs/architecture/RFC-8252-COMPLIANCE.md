# RFC 8252 OAuth 2.0 for Native Apps - Compliance

PersonalFLOW implements OAuth 2.0 for Gmail and LinkedIn integrations in compliance with [RFC 8252: OAuth 2.0 for Native Apps](https://datatracker.ietf.org/doc/html/rfc8252). This document is the single source of truth for how PersonalFLOW handles OAuth security.

## Overview

RFC 8252 defines best practices for OAuth 2.0 in native (desktop/mobile) applications. Key principles:

- Native apps are **public clients** and cannot protect embedded secrets
- Authorization must happen in the **system browser**, never in embedded webviews
- **PKCE** (Proof Key for Code Exchange) replaces client secrets for code exchange security
- Redirect URIs should use the **loopback interface** or custom URI schemes

## Compliance Summary

| RFC 8252 Requirement | Section | Status | Notes |
|---|---|---|---|
| PKCE (S256) | 8.1 | Compliant | 64-byte crypto-random code verifier, SHA-256 challenge |
| External user-agent | 8.12 | Compliant | `shell.openExternal()`, no embedded webviews |
| Loopback interface redirect | 8.3 | Compliant | `http://127.0.0.1:DYNAMIC_PORT/callback` -- primary method |
| Custom URI scheme redirect | 7.1 | Available | Implemented but not used (providers do not support it) |
| No client_secret | 8.5 | Compliant | Only `client_id` required; PKCE provides security |
| Secure state parameter | 5.3.5 | Compliant | 256-bit entropy, validated, 10-minute expiry |
| Secure token storage | Best practice | Compliant | OS keychain (macOS Keychain, Windows DPAPI, Linux libsecret) |

## Key Security Features

### PKCE (Proof Key for Code Exchange)

Native apps MUST use PKCE to protect against authorization code interception (RFC 8252 Section 8.1).

PersonalFLOW generates a 64-byte cryptographically random code verifier using `crypto.randomBytes()`, derives a SHA-256 code challenge, and encrypts the verifier with Electron `safeStorage` before temporary storage. The code verifier is sent during token exchange; no `client_secret` is transmitted.

- **Generation**: `generateCodeVerifier()` in `GmailService.ts`
- **Challenge**: `generateCodeChallenge()` in `GmailService.ts`
- **Method**: S256 (SHA-256)

### External Browser

Native apps MUST use an external user-agent and MUST NOT use embedded webviews (RFC 8252 Section 8.12). Embedded webviews allow credential phishing and cookie theft.

Both `GmailService.ts` and `LinkedInService.ts` use `shell.openExternal(authUrl)` to open the authorization URL in the user's default system browser.

### Loopback Interface Redirect (Primary Method)

Google and LinkedIn both **require HTTP-based redirect URIs** for desktop applications. Neither provider supports custom URI schemes.

PersonalFLOW uses `OAuthRedirectHandler.startLoopbackServer()` to start a temporary HTTP server on the loopback interface:

- **Host**: `127.0.0.1` (NOT `localhost`, which can resolve to remote addresses per RFC 8252)
- **Port**: Dynamic (port `0` for random assignment, as RFC 8252 recommends)
- **URI format**: `http://127.0.0.1:{port}/callback`
- **Timeout**: Server auto-shuts down after 5 minutes to prevent port exhaustion
- **Cleanup**: Server stops after successful callback

### Custom URI Scheme (Available but Not Used)

`OAuthRedirectHandler` registers `com.personalflow.app://oauth/callback` as a custom URI scheme using Electron's `setAsDefaultProtocolClient()`. Platform handling:

- macOS/Linux: `app.on('open-url', ...)` event
- Windows: `app.on('second-instance', ...)` event

**This scheme is not used for Google or LinkedIn OAuth.** Both providers reject custom URI schemes. The implementation exists for potential future integrations with providers that do support them.

### No client_secret in Native Apps

Native apps are public clients -- anyone can decompile the binary and extract embedded secrets. PersonalFLOW does not use `client_secret` in any OAuth flow. PKCE provides equivalent protection.

Connector metadata reflects this:

```typescript
// GmailConnector.ts and LinkedInConnector.ts
requiredCredentials: ['client_id'],
optionalCredentials: [],
version: '2.0.0',
```

### Secure State Parameter

The `state` parameter prevents CSRF attacks (RFC 8252 Section 5.3.5):

1. Generated with 32 bytes of crypto-random data (256 bits of entropy) via `generateSecureToken()` in `GmailService.ts`
2. Stored with the encrypted PKCE code verifier and a 10-minute expiration
3. Validated on callback -- must match a stored, unexpired state
4. Deleted immediately after use (single-use)

### Secure Token Storage

OAuth tokens are stored in the OS keychain, never in the SQLite database:

- **macOS**: Keychain
- **Windows**: Credential Vault (DPAPI)
- **Linux**: libsecret

**Gmail**: `storeTokensInKeychain()` in `GmailService.ts` with service name `personalflow-gmail-oauth`

**LinkedIn**: `storeTokensInKeychain()` in `LinkedInApiHelpers.ts` (imported by `LinkedInService.ts`) with service name `personalflow-linkedin-oauth`

The underlying platform abstraction is in `PlatformSecureStorage.ts`, which wraps the keychain utility.

## Architecture

### OAuthRedirectHandler (RFC 8252 Compliant)

**File**: `src/electron/oauth/OAuthRedirectHandler.ts`

Singleton that manages all RFC 8252 compliant OAuth redirects:

- `startLoopbackServer(config)` -- starts HTTP server on loopback interface with dynamic port
- `getCustomSchemeRedirectUri()` -- returns custom URI scheme (not used for current providers)
- `registerCallback(state, handler)` -- registers a handler for a specific OAuth state
- `stopLoopbackServer()` -- stops the HTTP server and cleans up resources
- `cleanup()` -- clears all handlers and stops server

The handler also manages LinkedIn contact import deep links via `registerLinkedinImportHandler()`.

### Service Layer

**GmailService** (`src/services/kg/integrations/GmailService.ts`):
- Uses `OAuthRedirectHandler.startLoopbackServer()` for redirect URI
- Implements PKCE generation and validation
- Stores tokens in OS keychain

**LinkedInService** (`src/services/kg/integrations/LinkedInService.ts`):
- Uses `OAuthRedirectHandler.startLoopbackServer()` for redirect URI
- Imports `storeTokensInKeychain()` and `getTokensFromKeychain()` from `LinkedInApiHelpers.ts`
- PKCE code verifier required for token exchange

**LinkedInApiHelpers** (`src/services/kg/integrations/LinkedInApiHelpers.ts`):
- Contains `storeTokensInKeychain()`, `getTokensFromKeychain()`, and other LinkedIn API utilities
- Extracted from `LinkedInService.ts` for file size management

**Connectors** (`src/services/kg/integrations/connectors/`):
- `GmailConnector.ts` and `LinkedInConnector.ts` both specify `requiredCredentials: ['client_id']` and `version: '2.0.0'`

### Legacy OAuth Callback Server (Not RFC 8252 Compliant)

**File**: `src/electron/oauthCallbackServer.ts`

This is a **separate, legacy** OAuth callback server that predates the RFC 8252 implementation. It is **not compliant** with RFC 8252:

- Uses hardcoded ports (8080, 8081, 8082) instead of dynamic port assignment
- Forwards callbacks by loading a URL into the Electron `BrowserWindow` rather than using registered callback handlers
- Also serves as the LinkedIn extension API server (routes `/api/linkedin/*` requests)

This server coexists with `OAuthRedirectHandler` but serves different purposes. The compliant OAuth flows in `GmailService` and `LinkedInService` use `OAuthRedirectHandler`, not this legacy server.

## Testing

### Manual Testing Steps

1. **Loopback server**: Trigger an OAuth flow, verify the redirect URI uses `127.0.0.1` with a random port (not `localhost`, not a hardcoded port).

2. **PKCE**: In browser dev tools (Network tab), verify the authorization URL contains `code_challenge` and `code_challenge_method=S256`. Verify the token exchange request contains `code_verifier` and no `client_secret`.

3. **Token storage**: On macOS, open Keychain Access and search for `personalflow-gmail-oauth` or `personalflow-linkedin-oauth`. Verify tokens are stored there and not in the SQLite database.

4. **Custom URI scheme**: Run `open "com.personalflow.app://oauth/callback?code=test&state=test"` on macOS. PersonalFLOW should receive the callback (though this scheme is not used in production OAuth flows).

5. **External browser**: Verify the OAuth consent screen opens in the system default browser, not in an embedded webview.

### Security Audit Checklist

- [ ] No `client_secret` in source code, environment variables, or configuration
- [ ] PKCE used in all OAuth flows with S256 method
- [ ] Code verifier is 64 bytes (512 bits of entropy)
- [ ] Code verifier encrypted with `safeStorage` before temporary storage
- [ ] Tokens stored in OS keychain, never in SQLite
- [ ] Loopback server uses `127.0.0.1` (not `localhost`)
- [ ] Loopback server uses dynamic port (port `0`)
- [ ] Loopback server auto-shuts down after timeout
- [ ] State parameter is cryptographically random (256 bits)
- [ ] State parameter validated and single-use
- [ ] State parameter expires after 10 minutes
- [ ] External browser used for authorization (no embedded webviews)
- [ ] Custom URI scheme registered but not used for Google/LinkedIn

## References

- [RFC 8252: OAuth 2.0 for Native Apps](https://datatracker.ietf.org/doc/html/rfc8252)
- [RFC 7636: Proof Key for Code Exchange (PKCE)](https://datatracker.ietf.org/doc/html/rfc7636)
- [Google OAuth 2.0 for Desktop Apps](https://developers.google.com/identity/protocols/oauth2/native-app)
- [LinkedIn OAuth 2.0 Authorization Code Flow](https://learn.microsoft.com/en-us/linkedin/shared/authentication/authorization-code-flow)

---

**Last Updated**: 2026-03-06
