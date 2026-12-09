// SPDX-License-Identifier: EUPL-1.2
/**
 * NetworkAllowlistService - Static allowlist of permitted outbound network domains
 *
 * PersonalFlow is a local-first, privacy-focused CRM. The ONLY legitimate
 * outbound connections are explicitly documented here with justification.
 *
 * Story 6-11: No Third-Party Data Transmission
 */

/** An allowed domain entry with justification */
export interface AllowedDomain {
  /** The domain pattern (e.g., "*.googleapis.com") */
  domain: string;
  /** Human-readable purpose */
  purpose: string;
  /** i18n key for the purpose */
  purpose_key: string;
  /** Category of the connection */
  category: 'integration' | 'update' | 'local';
  /** Whether user must authorize this connection */
  requires_consent: boolean;
}

/**
 * A third-party service the user chose to connect. Carries user data, so it
 * always requires consent.
 */
function integration(
  domain: string,
  purpose: string,
  purpose_key: string
): AllowedDomain {
  return {
    domain,
    purpose,
    purpose_key,
    category: 'integration',
    requires_consent: true,
  };
}

/** The update feed. Carries no user data beyond the request itself. */
function update(
  domain: string,
  purpose: string,
  purpose_key: string
): AllowedDomain {
  return {
    domain,
    purpose,
    purpose_key,
    category: 'update',
    requires_consent: false,
  };
}

/** Loopback only — never leaves the machine. */
function local(
  domain: string,
  purpose: string,
  purpose_key: string
): AllowedDomain {
  return {
    domain,
    purpose,
    purpose_key,
    category: 'local',
    requires_consent: false,
  };
}

/**
 * Static, auditable allowlist of permitted outbound domains.
 * Any new integration MUST add its domain here with justification.
 *
 * IMPORTANT: This is intentionally a frozen constant, not database-driven,
 * so that it can be audited in source control. It is meant to read as a table:
 * the category constructor carries the boilerplate so the domain and its
 * justification stay in the foreground.
 */
export const ALLOWED_DOMAINS: readonly AllowedDomain[] = Object.freeze([
  integration(
    '*.googleapis.com',
    'Gmail sync (user-authorized)',
    'privacy.allowlist.googleapis'
  ),
  integration(
    'accounts.google.com',
    'Google OAuth authentication',
    'privacy.allowlist.googleOAuth'
  ),
  integration(
    '*.linkedin.com',
    'LinkedIn profile capture and API (user-authorized)',
    'privacy.allowlist.linkedin'
  ),
  integration(
    '*.licdn.com',
    "LinkedIn's static asset CDN, used by the embedded LinkedIn tab",
    'privacy.allowlist.licdn'
  ),
  integration(
    'graph.microsoft.com',
    'Outlook / Microsoft calendar sync (user-authorized)',
    'privacy.allowlist.microsoftGraph'
  ),
  integration(
    'login.microsoftonline.com',
    'Microsoft OAuth authentication',
    'privacy.allowlist.microsoftOAuth'
  ),
  integration(
    'api.anthropic.com',
    'Anthropic provider (only with a user-supplied API key)',
    'privacy.allowlist.anthropic'
  ),
  integration(
    'api.openai.com',
    'OpenAI provider (only with a user-supplied API key)',
    'privacy.allowlist.openai'
  ),
  integration(
    'api.mistral.ai',
    'Mistral provider (only with a user-supplied API key)',
    'privacy.allowlist.mistral'
  ),
  integration(
    '*.posthog.com',
    'Anonymous usage telemetry (off by default, opt-in only)',
    'privacy.allowlist.posthog'
  ),
  update(
    'github.com',
    'Application update checks',
    'privacy.allowlist.updateServer'
  ),
  update(
    '*.github.com',
    'Application update downloads',
    'privacy.allowlist.updateDownload'
  ),
  local(
    'localhost',
    'Local AI models via Transformers.js',
    'privacy.allowlist.localhost'
  ),
  local(
    '127.0.0.1',
    'Local development and AI services',
    'privacy.allowlist.loopback'
  ),
  local(
    '[::1]',
    'Local AI through Ollama over IPv6 loopback',
    'privacy.allowlist.loopbackIpv6'
  ),
]);

/**
 * Known ad/tracking/data-broker library patterns to scan for in dependencies.
 * Used by the audit test to ensure none are present.
 */
export const BLOCKED_DEPENDENCY_PATTERNS: readonly string[] = Object.freeze([
  'google-analytics',
  'ga-lite',
  '@amplitude',
  'amplitude-js',
  'mixpanel',
  'segment-analytics',
  '@segment/',
  'hotjar',
  'fullstory',
  '@fullstory/',
  'heap-analytics',
  'pendo-agent',
  '@pendo/',
  'intercom-client',
  '@intercom/',
  'adjust-sdk',
  'appsflyer',
  'branch-sdk',
  'kochava',
  'singular-sdk',
  'facebook-pixel',
  'fb-pixel',
  'doubleclick',
  'adroll',
  'taboola',
  'outbrain',
  'criteo',
  'clevertap',
  'moengage',
  'braze',
  '@braze/',
  'clearbrain',
  'bugsnag',
  'newrelic',
  'datadog',
  'logrocket',
  '@logrocket/',
  'smartlook',
  'mouseflow',
  'crazyegg',
]);

/**
 * Get all allowed domains
 */
export function getAllowedDomains(): readonly AllowedDomain[] {
  return ALLOWED_DOMAINS;
}

/**
 * Build CSP `connect-src` sources from the allowlist, so the renderer policy
 * and the enforcement guards cannot drift apart.
 *
 * Loopback entries (`category: 'local'`) are deliberately excluded: the
 * renderer reaches local AI through IPC, never directly, so granting it
 * localhost would loosen the policy for no gain. The dev CSP adds its own
 * localhost/websocket sources separately.
 *
 * @returns CSP source expressions, e.g. `https://*.googleapis.com`
 */
export function toCspSources(): string[] {
  return ALLOWED_DOMAINS.filter((entry) => entry.category !== 'local').map(
    (entry) => `https://${entry.domain}`
  );
}

/**
 * Check if a URL's domain is in the allowlist.
 *
 * @param url - The URL to verify
 * @returns true if the URL's host matches an allowed domain pattern
 */
export function verifyRequest(url: string): boolean {
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase();

    return ALLOWED_DOMAINS.some((entry) => matchDomain(hostname, entry.domain));
  } catch {
    // Invalid URL - reject
    return false;
  }
}

/**
 * Match a hostname against a domain pattern.
 * Supports wildcard patterns like "*.googleapis.com"
 */
function matchDomain(hostname: string, pattern: string): boolean {
  const lowerPattern = pattern.toLowerCase();

  if (lowerPattern.startsWith('*.')) {
    // Wildcard: match the suffix
    const suffix = lowerPattern.slice(1); // ".googleapis.com"
    return hostname.endsWith(suffix) || hostname === lowerPattern.slice(2);
  }

  // Exact match
  return hostname === lowerPattern;
}
