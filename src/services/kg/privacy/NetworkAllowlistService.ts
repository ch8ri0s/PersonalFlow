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
 * Static, auditable allowlist of permitted outbound domains.
 * Any new integration MUST add its domain here with justification.
 *
 * IMPORTANT: This is intentionally a frozen constant, not database-driven,
 * so that it can be audited in source control.
 */
export const ALLOWED_DOMAINS: readonly AllowedDomain[] = Object.freeze([
  {
    domain: '*.googleapis.com',
    purpose: 'Gmail sync (user-authorized)',
    purpose_key: 'privacy.allowlist.googleapis',
    category: 'integration',
    requires_consent: true,
  },
  {
    domain: 'accounts.google.com',
    purpose: 'Google OAuth authentication',
    purpose_key: 'privacy.allowlist.googleOAuth',
    category: 'integration',
    requires_consent: true,
  },
  {
    domain: '*.linkedin.com',
    purpose: 'LinkedIn profile capture and API (user-authorized)',
    purpose_key: 'privacy.allowlist.linkedin',
    category: 'integration',
    requires_consent: true,
  },
  {
    domain: '*.licdn.com',
    purpose: "LinkedIn's static asset CDN, used by the embedded LinkedIn tab",
    purpose_key: 'privacy.allowlist.licdn',
    category: 'integration',
    requires_consent: true,
  },
  {
    domain: 'graph.microsoft.com',
    purpose: 'Outlook / Microsoft calendar sync (user-authorized)',
    purpose_key: 'privacy.allowlist.microsoftGraph',
    category: 'integration',
    requires_consent: true,
  },
  {
    domain: 'login.microsoftonline.com',
    purpose: 'Microsoft OAuth authentication',
    purpose_key: 'privacy.allowlist.microsoftOAuth',
    category: 'integration',
    requires_consent: true,
  },
  {
    domain: 'api.anthropic.com',
    purpose: 'Anthropic provider (only with a user-supplied API key)',
    purpose_key: 'privacy.allowlist.anthropic',
    category: 'integration',
    requires_consent: true,
  },
  {
    domain: 'api.openai.com',
    purpose: 'OpenAI provider (only with a user-supplied API key)',
    purpose_key: 'privacy.allowlist.openai',
    category: 'integration',
    requires_consent: true,
  },
  {
    domain: 'api.mistral.ai',
    purpose: 'Mistral provider (only with a user-supplied API key)',
    purpose_key: 'privacy.allowlist.mistral',
    category: 'integration',
    requires_consent: true,
  },
  {
    domain: '*.posthog.com',
    purpose: 'Anonymous usage telemetry (off by default, opt-in only)',
    purpose_key: 'privacy.allowlist.posthog',
    category: 'integration',
    requires_consent: true,
  },
  {
    domain: 'github.com',
    purpose: 'Application update checks',
    purpose_key: 'privacy.allowlist.updateServer',
    category: 'update',
    requires_consent: false,
  },
  {
    domain: '*.github.com',
    purpose: 'Application update downloads',
    purpose_key: 'privacy.allowlist.updateDownload',
    category: 'update',
    requires_consent: false,
  },
  {
    domain: 'localhost',
    purpose: 'Local AI models via Transformers.js',
    purpose_key: 'privacy.allowlist.localhost',
    category: 'local',
    requires_consent: false,
  },
  {
    domain: '127.0.0.1',
    purpose: 'Local development and AI services',
    purpose_key: 'privacy.allowlist.loopback',
    category: 'local',
    requires_consent: false,
  },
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
