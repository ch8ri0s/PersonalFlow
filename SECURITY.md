# Security Policy

## Reporting a Vulnerability

If you discover a security vulnerability in PersonalFLOW, please report it responsibly:

1. **Do NOT open a public GitHub issue** for security vulnerabilities
2. Email security concerns to the maintainer directly
3. Include a description of the vulnerability, steps to reproduce, and potential impact
4. You will receive an acknowledgment within 72 hours

## Supported Versions

| Version | Supported |
| ------- | --------- |
| 0.6.x   | Yes       |
| 0.5.x   | Yes       |
| < 0.5   | No        |

## Security Architecture

PersonalFLOW is a **local-first desktop application**. All data stays on the user's machine unless they explicitly configure external integrations (Gmail, LinkedIn).

### Electron Hardening

- `nodeIntegration: false` -- Node.js APIs not exposed to renderer
- `contextIsolation: true` -- Renderer runs in isolated context
- `sandbox: true` -- Renderer process fully sandboxed
- `webSecurity: true` in production -- Same-origin policy enforced
- External navigation blocked -- Only allowed origins can load
- IPC channel whitelist -- 56 prefix patterns + 9 exact channels validated in preload

### Cryptography

| Purpose             | Algorithm                 | Details                                               |
| ------------------- | ------------------------- | ----------------------------------------------------- |
| Database encryption | AES-256-CBC               | Via SQLite3MultipleCiphers (SQLCipher-compatible)     |
| E2E encryption      | X25519 ECDH + AES-256-GCM | Key exchange via tweetnacl, encryption via Web Crypto |
| Key derivation      | PBKDF2-SHA256             | 100,000 iterations, 32-byte output                    |
| Password hashing    | bcrypt                    | Cost factor 12                                        |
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

Dependency vulnerabilities are tracked via `npm audit`. As of v0.5.3, there are **zero production dependency CVEs**.
