# Security Policy

## Reporting a Vulnerability

Please report security problems privately. **Do not open a public issue, pull
request or discussion** for a vulnerability.

1. Go to the repository's **Security** tab and click **Report a vulnerability**
   ([direct link](https://github.com/ch8ri0s/PersonalFlow/security/advisories/new)).
2. Describe the problem, the steps to reproduce it, the affected version and the
   impact you expect.
3. You will get an acknowledgement within 72 hours. We will keep you informed
   while we work on a fix, and credit you in the advisory unless you prefer
   otherwise.

Please give us a reasonable time to release a fix before you disclose the
problem publicly.

## Supported Versions

Security fixes go into the latest release only.

| Version | Supported |
| ------- | --------- |
| 2.1.x   | Yes       |
| < 2.1   | No        |

## Security Architecture

PersonalFLOW is a **local-first desktop application**. Contact data stays on the user's machine unless they connect an AI assistant, which receives what it looks up. The Gmail, LinkedIn, calendar and Outlook integrations are still in the code but switched off in this release.

### Electron Hardening

- `nodeIntegration: false` -- Node.js APIs not exposed to renderer
- `contextIsolation: true` -- Renderer runs in isolated context
- `sandbox: true` -- Renderer process fully sandboxed
- `webSecurity: true` in production -- Same-origin policy enforced
- External navigation blocked -- Only allowed origins can load
- IPC channel whitelist -- channel names validated in preload against an allowlist

### Cryptography

| Purpose             | Algorithm                 | Details                                               |
| ------------------- | ------------------------- | ----------------------------------------------------- |
| Database encryption | AES-256-CBC               | Via SQLite3MultipleCiphers (SQLCipher-compatible)     |
| E2E encryption      | X25519 ECDH + AES-256-GCM | Key exchange via tweetnacl, encryption via Web Crypto |
| Key derivation      | PBKDF2-SHA256             | 100,000 iterations, 32-byte output                    |
| Password hashing    | bcrypt (bcryptjs)         | Cost factor 12                                        |
| Key storage         | OS keychain               | macOS Keychain via Electron safeStorage               |

### Input Validation

Seven-layer defense-in-depth:

1. **IPC channel whitelist** -- Preload script validates channel names
2. **Payload size limits** -- 10MB maximum per IPC request
3. **Schema validation** -- Zod schemas on every IPC handler
4. **Service validation** -- Domain-specific validation in service layer
5. **SQL parameterization** -- All queries use prepared statements (better-sqlite3)
6. **HTML sanitization** -- DOMPurify for any user-generated HTML
7. **SQL identifier validation** -- Column/table names validated against injection patterns

### Content Security Policy

Production CSP enforces:

- `default-src 'self'`
- `script-src 'self'` (no inline/eval)
- `object-src 'none'`
- `frame-ancestors 'none'`
- `upgrade-insecure-requests`

Only allowlisted external domains (googleapis.com, accounts.google.com, github.com) are permitted in `connect-src`.

### OAuth Security

- OAuth 2.0 with PKCE for Gmail and LinkedIn integrations
- RFC 8252 compliant (native app OAuth)
- Client secrets stored in OS keychain, not in database
- State tokens with 10-minute TTL
- DNS rebinding protection on loopback callback server

## Known Limitations

- **Development mode** relaxes CSP (`unsafe-inline`, `unsafe-eval` for Vite HMR) and disables `webSecurity` for cross-origin dev server requests. These are never active in production builds.
- **sqlite-vec** dependency is alpha software (v0.1.7-alpha.2). It is used for vector similarity search and does not handle sensitive data directly.
- **Database encryption** is opt-in. Users must run `npm run enable-encryption` to encrypt their local database.

## Dependencies

Security-relevant ESLint plugins are active in CI:

- `eslint-plugin-security` -- Detects dangerous patterns
- `eslint-plugin-no-secrets` -- Prevents hardcoded credentials
- `eslint-plugin-sonarjs` -- Code quality and complexity analysis

Dependency vulnerabilities are tracked with `npm audit` and Dependabot, which
opens pull requests for vulnerable dependencies and GitHub Actions.
