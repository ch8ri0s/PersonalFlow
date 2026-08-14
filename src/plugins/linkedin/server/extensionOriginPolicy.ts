// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Which Chrome extension may talk to the local LinkedIn API server.
 *
 * Split out of `linkedinApiServer.ts` (which had grown past the 500-line
 * budget once the capture-consent gate and the Story 57.2 diagnostics sink
 * landed side by side) as a cohesive unit: everything here answers one
 * question — "is this Origin allowed, and does it get to claim the pin?" —
 * and touches no HTTP plumbing. Sibling of `./captureConsentGate.ts`, which
 * owns the other half of the admission decision.
 *
 * The port below is declared HERE rather than imported from
 * `linkedinApiServer.ts` so the dependency runs one way only
 * (server -> policy) and there is no import cycle. `LinkedinApiHandlers`
 * declares a structurally identical `getApprovedExtensionIds`, so a handlers
 * object satisfies this without either module importing the other's type.
 */
import { logger } from '../../../utils/logger';

const CHROME_EXTENSION_SCHEME = 'chrome-extension://';

/**
 * The single capability this module needs from the host. Optional, because a
 * handlers object built without it must degrade to the pre-pinning behavior
 * rather than throw or lock the extension out.
 */
export interface ExtensionPinReader {
  getApprovedExtensionIds?: () => string[];
}

export type ExtensionOriginDecision =
  | { allowed: true; extension_id: string; pinnable: boolean }
  | {
      allowed: false;
      extension_id: string | null;
      reason: 'not_extension' | 'not_env_allowlisted' | 'not_pinned';
    };

/**
 * Extract the extension ID from a `chrome-extension://<id>` Origin header.
 * Returns null for any non-extension origin (including a missing Origin, as
 * on the app's own main-process self-ping).
 *
 * Chrome sends the Origin as scheme + ID with no path, but we defensively
 * strip anything after the first `/` so a crafted
 * `chrome-extension://good/../evil` style value can never be compared as a
 * whole against the pin list.
 */
export function extractExtensionId(origin: string | undefined): string | null {
  if (!origin?.startsWith(CHROME_EXTENSION_SCHEME)) return null;
  const id = origin.slice(CHROME_EXTENSION_SCHEME.length).split('/')[0].trim();
  return id.length > 0 ? id : null;
}

/**
 * Ops override: an explicit allowlist of Chrome extension IDs permitted to
 * talk to this server, from PF_LINKEDIN_EXTENSION_IDS (comma-separated).
 *
 * The unpacked dev build of extensions/linkedin has no "key" field in its
 * manifest, so its extension ID is not stable across machines/reinstalls —
 * there is nothing fixed to ship as a default. When this env var is set it is
 * AUTHORITATIVE and disables trust-on-first-use pinning entirely; when unset
 * (the normal case) the TOFU pin below governs.
 */
function getEnvAllowedExtensionIds(): string[] {
  const raw = process.env.PF_LINKEDIN_EXTENSION_IDS;
  if (!raw) return [];
  return raw
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
}

/**
 * Read the host-persisted TOFU pin list.
 *
 * Returns `null` when the host did not wire `getApprovedExtensionIds` — that
 * means there is no place to persist a pin, so the server degrades to the
 * pre-pinning behavior (accept any extension origin) rather than locking the
 * extension out.
 */
function getPinnedExtensionIds(handlers?: ExtensionPinReader): string[] | null {
  const read = handlers?.getApprovedExtensionIds;
  if (!read) return null;
  try {
    const ids = read();
    if (!Array.isArray(ids)) return [];
    return ids.filter((id): id is string => typeof id === 'string' && !!id);
  } catch (error) {
    logger.warn('LinkedIn API: failed to read approved extension IDs', {
      error: (error as Error).message,
    });
    // Fail into TOFU (empty pin list) rather than allow-all.
    return [];
  }
}

/**
 * Decide whether an Origin may talk to the LinkedIn API server, and — when it
 * may — whether this request is the one that gets to claim the TOFU pin.
 *
 * Precedence:
 *  1. PF_LINKEDIN_EXTENSION_IDS set → membership in that list, full stop.
 *  2. No pin persistence wired      → legacy allow-all for extension origins.
 *  3. Pin list empty                → allow AND mark pinnable (first caller wins).
 *  4. Pin list non-empty            → membership in the pin list.
 */
export function evaluateExtensionOrigin(
  origin: string | undefined,
  handlers?: ExtensionPinReader
): ExtensionOriginDecision {
  const extension_id = extractExtensionId(origin);
  if (!extension_id) {
    return { allowed: false, extension_id: null, reason: 'not_extension' };
  }

  const envIds = getEnvAllowedExtensionIds();
  if (envIds.length > 0) {
    return envIds.includes(extension_id)
      ? { allowed: true, extension_id, pinnable: false }
      : { allowed: false, extension_id, reason: 'not_env_allowlisted' };
  }

  const pinned = getPinnedExtensionIds(handlers);
  if (pinned === null) {
    return { allowed: true, extension_id, pinnable: false };
  }
  if (pinned.length === 0) {
    return { allowed: true, extension_id, pinnable: true };
  }
  return pinned.includes(extension_id)
    ? { allowed: true, extension_id, pinnable: false }
    : { allowed: false, extension_id, reason: 'not_pinned' };
}

export function isAllowedExtensionOrigin(
  origin: string | undefined,
  handlers?: ExtensionPinReader
): boolean {
  return evaluateExtensionOrigin(origin, handlers).allowed;
}
