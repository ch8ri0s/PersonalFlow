// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * HTTP-layer enforcement of the `linkedin_extension_capture` consent.
 *
 * Split out of `./linkedinApiServer.ts` only to keep that file under the
 * `max-lines` budget; it is the wire half of `../extensionCaptureConsent.ts`
 * (the Consent-entity half) and deliberately imports nothing from it, so the
 * server module never pulls the IPC factory into its import graph.
 */
import { ServerResponse } from 'node:http';
import { URL } from 'node:url';
import { logger } from '../../../utils/logger';

/**
 * Stable machine-readable refusal code for "the user has not granted
 * `linkedin_extension_capture` consent". The Chrome extension branches on this
 * exact string (`extensions/linkedin/utils/api-client.js`) to show an
 * actionable message and to NOT queue the request for retry — it is a
 * deliberate refusal, not an offline blip. Do not rename without updating the
 * extension.
 */
export const CAPTURE_CONSENT_REQUIRED_CODE = 'consent_required';

/** Human-readable companion to the code above. */
export const CAPTURE_CONSENT_REQUIRED_MESSAGE =
  'LinkedIn contact capture is not allowed yet. Open PersonalFLOW → Settings → Integrations → LinkedIn and allow contact capture.';

/**
 * Refuse a knowledge-graph-touching route when the user has not explicitly
 * granted capture consent in the app.
 *
 * Gated (by the sole call site in `routeLinkedinApi`): the whole authenticated
 * surface — `GET /lookup`, `GET /check`, `POST /contact`,
 * `POST /contacts/batch`, `PUT /contact/:id` — and, by construction, any
 * future route added to `routeAuthenticatedApi`. That is deliberate:
 * deny-by-default, so a new KG route cannot ship ungated.
 *
 * NOT gated: `GET /health` and `GET /auth`, handled earlier in
 * `handleUnauthenticatedRoute` — the extension must still be able to report
 * its status and explain why capture is refused.
 *
 * @param isGranted Sync consent read, or `undefined` when the host did not
 *   wire one — in which case there is NO gate and behavior is byte-for-byte
 *   what it was before consent existed.
 * @returns true when the request was refused (response already written).
 */
export function enforceCaptureConsent(
  res: ServerResponse,
  url: URL,
  isGranted?: () => boolean
): boolean {
  if (!isGranted) return false;

  let granted = false;
  try {
    granted = isGranted() === true;
  } catch (error) {
    // Fail CLOSED: an unreadable consent state is "not granted".
    logger.warn('LinkedIn API: consent read failed; refusing capture', {
      error: (error as Error).message,
    });
    granted = false;
  }

  if (granted) return false;

  logger.info('LinkedIn API: refused a capture route — consent not granted', {
    pathname: url.pathname,
  });
  res.writeHead(403, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify({
      success: false,
      code: CAPTURE_CONSENT_REQUIRED_CODE,
      error: CAPTURE_CONSENT_REQUIRED_MESSAGE,
    })
  );
  return true;
}
