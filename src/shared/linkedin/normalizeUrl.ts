// SPDX-License-Identifier: EUPL-1.2
/**
 * Canonical LinkedIn URL normalization — Story 50.1.
 *
 * A pure, dependency-free primitive that maps every formatting variant of a
 * LinkedIn profile URL to one canonical identity string
 * (`linkedin.com/in/<slug>`). It is the foundation of Epic 50's dedupe loop:
 * 50.2 hashes the canonical string as a blocking key, 50.3 uses it to route
 * a re-captured profile to an UPDATE instead of a duplicate.
 *
 * The single load-bearing property is that normalization is **deterministic
 * and total**: every input maps to exactly one canonical string OR an explicit
 * typed non-result — so two captures of the same person always collide, and a
 * non-profile URL (a company/school/post) can never be mistaken for a person's
 * identity key.
 *
 * Uses only the DOM/Node-agnostic `URL` global plus string ops — safe to
 * consume from both the Electron main process (50.2/50.3) and, after bundling,
 * the renderer (50.4). No I/O, no DB, no IPC, no npm dependency.
 */

/**
 * Discriminated result of {@link normalizeLinkedInUrl}. Callers cannot
 * accidentally treat a non-profile/invalid input as an identity key because the
 * `canonical` field only exists on the `profile` branch.
 */
export type LinkedInUrlNormalization =
  | { kind: 'profile'; canonical: string; slug: string }
  | { kind: 'non-profile'; reason: 'company' | 'school' | 'post' | 'other' }
  | { kind: 'invalid'; reason: 'empty' | 'not-linkedin' | 'unparseable' };

/**
 * First-path-segment → non-profile reason. Anything else that isn't `in`
 * falls through to `other`. A `Map` (not a plain object) avoids
 * `security/detect-object-injection` on the dynamic-key lookup.
 */
const NON_PROFILE_SEGMENTS = new Map<
  string,
  'company' | 'school' | 'post' | 'other'
>([
  ['company', 'company'],
  ['companies', 'company'],
  ['school', 'school'],
  ['posts', 'post'],
  ['pulse', 'post'],
  ['feed', 'other'],
]);

const SCHEME_PREFIX = /^[a-z][a-z0-9+.-]*:\/\//i;

/**
 * Normalize a LinkedIn URL to its canonical identity form.
 *
 * Canonical form for a profile is `linkedin.com/in/<slug>`: scheme stripped,
 * `www.`/country/language subdomains stripped, host lowercased, slug lowercased
 * but otherwise byte-stable (Unicode and percent-encoding preserved, the
 * disambiguation hash-suffix kept), query string and fragment removed, trailing
 * and duplicate slashes collapsed. Never throws.
 */
export function normalizeLinkedInUrl(input: string): LinkedInUrlNormalization {
  // Total on any input, including non-strings passed via `as any`.
  if (typeof input !== 'string') return { kind: 'invalid', reason: 'empty' };

  const trimmed = input.trim();
  if (trimmed.length === 0) return { kind: 'invalid', reason: 'empty' };

  // Prepend a scheme so `URL` can parse bare hosts like `linkedin.com/in/x`.
  const withScheme = SCHEME_PREFIX.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { kind: 'invalid', reason: 'unparseable' };
  }

  // Validate the host via the parsed URL (this also defeats userinfo spoofing
  // like `www.linkedin.com@evil.com`, where hostname resolves to `evil.com`).
  // Strip any subdomain by requiring the last two labels to be `linkedin.com`.
  const labels = url.hostname.toLowerCase().split('.');
  if (labels.length < 2 || labels.slice(-2).join('.') !== 'linkedin.com') {
    return { kind: 'invalid', reason: 'not-linkedin' };
  }

  // Extract the path from the RAW input rather than `url.pathname`, because the
  // URL API percent-encodes non-ASCII path characters — which would break the
  // byte-stable-slug guarantee (AC3). Host is already validated above.
  const rawNoScheme = trimmed.replace(SCHEME_PREFIX, '');
  const rawBeforeQuery = rawNoScheme.split(/[?#]/, 1)[0];
  const firstSlash = rawBeforeQuery.indexOf('/');
  const rawPath = firstSlash >= 0 ? rawBeforeQuery.slice(firstSlash) : '';

  // Collapse duplicate/trailing slashes by dropping empty segments.
  const segments = rawPath.split('/').filter((segment) => segment.length > 0);
  if (segments.length === 0) return { kind: 'non-profile', reason: 'other' };

  const firstSegment = segments[0].toLowerCase();
  if (firstSegment !== 'in') {
    return {
      kind: 'non-profile',
      reason: NON_PROFILE_SEGMENTS.get(firstSegment) ?? 'other',
    };
  }

  // Profile path is `/in/<slug>`; an empty slug is not an identity.
  const rawSlug = segments[1];
  if (!rawSlug) return { kind: 'non-profile', reason: 'other' };

  const slug = rawSlug.toLowerCase();
  return { kind: 'profile', canonical: `linkedin.com/in/${slug}`, slug };
}

/**
 * Convenience wrapper for call sites (50.2 key generation, 50.3 lookup) that
 * only want the canonical string or nothing. Returns the canonical form for a
 * profile URL, `null` for every non-profile/invalid input.
 */
export function normalizeLinkedInUrlOrNull(input: string): string | null {
  const result = normalizeLinkedInUrl(input);
  return result.kind === 'profile' ? result.canonical : null;
}
