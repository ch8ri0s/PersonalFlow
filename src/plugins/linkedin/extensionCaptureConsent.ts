// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn Chrome-extension capture — Consent entity helpers + gate.
 *
 * Models `./dma/dmaConsent.ts` (the house pattern) but is scoped exclusively
 * to the `linkedin_extension_capture` consent_type. It NEVER reads or writes
 * `linkedin_dma` or `linkedin_integration` consents — each connector owns its
 * own consent record, end to end.
 *
 * ## Why this exists
 *
 * The DMA connector has a full consent lifecycle. The Chrome-extension capture
 * path — which reads LinkedIn profile pages and therefore carries MORE legal
 * exposure — had none: `LinkedInService` only writes a `linkedin_integration`
 * consent inside its OAuth flow, and extension capture over the local HTTP
 * server never requires that OAuth. This closes that gap.
 *
 * ## Discipline (non-negotiable)
 *
 * - **Seeded FALSE.** Absent consent means "not granted". Nothing here ever
 *   writes a Consent entity as a side effect of a read, of hydration, or of
 *   the extension merely being installed/talking to us. Fabricating an audit
 *   trail is precisely the anti-pattern this module exists to prevent.
 * - **`grant()` is the ONLY writer of `granted: true`,** and it is reachable
 *   only from the explicit in-app opt-in (`linkedin:setExtensionCaptureConsent`).
 * - **Fail closed.** Any read failure (service error, throw, malformed data)
 *   resolves to "not granted", never to "assume granted".
 */
import { z } from 'zod';
import { logger } from '../../utils/logger';
import type { EntityService } from '../../services/kg/EntityService.types';
import type {
  IPCHandlerFactory,
  IPCHandlerConfig,
} from '../../electron/handlers/ipcHandlerFactory';

/**
 * consent_type for the Chrome-extension capture path. Distinct from
 * `linkedin_dma` (the DMA API connector) and `linkedin_integration` (the
 * LinkedInService OAuth flow) — the three are never conflated.
 */
export const EXTENSION_CAPTURE_CONSENT_TYPE = 'linkedin_extension_capture';

/**
 * Plain-language statement of what the extension reads, stored on the Consent
 * entity so the audit record carries the disclosure the user actually agreed
 * to — not just a boolean. Mirrors the settings-card copy
 * (`settings.linkedinExtension.consentDisclosure*` in en/fr).
 */
export const EXTENSION_CAPTURE_CONSENT_PURPOSE =
  'Read the LinkedIn profile page you are viewing (name, headline, job title, ' +
  'company, location, profile photo, and email/phone only when LinkedIn’s ' +
  'contact-info panel is open) so it can be saved as a contact in PersonalFLOW.';

/** Data categories the extension may read. Persisted with the consent record. */
export const EXTENSION_CAPTURE_CONSENT_SCOPES = [
  'profile_name',
  'profile_headline',
  'job_title',
  'company',
  'location',
  'profile_photo',
  'contact_info_email_phone',
] as const;

export interface ExtensionCaptureConsentSnapshot {
  granted: boolean;
  granted_at: string | Date | null;
  granted_scopes: string[];
  revocable: boolean;
}

/**
 * Most recent granted `linkedin_extension_capture` consent, or `null` when
 * none exists. PURE READ — never creates or mutates an entity.
 */
export async function getExtensionCaptureConsent(
  entityService: EntityService
): Promise<ExtensionCaptureConsentSnapshot | null> {
  let result;
  try {
    result = await entityService.queryEntities({
      type: 'Consent',
      properties: {
        consent_type: EXTENSION_CAPTURE_CONSENT_TYPE,
        granted: true,
      },
    });
  } catch (error) {
    // Fail closed: an unreadable consent store is "not granted".
    logger.error('Failed to read LinkedIn extension capture consent', {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }

  if (!result?.success || !result.data || result.data.entities.length === 0) {
    return null;
  }

  // Most recent by granted_at (defensive: entities aren't guaranteed sorted).
  const sorted = [...result.data.entities].sort((a, b) => {
    const aTime = new Date(a.properties?.granted_at ?? 0).getTime();
    const bTime = new Date(b.properties?.granted_at ?? 0).getTime();
    return bTime - aTime;
  });
  const consent = sorted[0];

  const scopes = consent.properties?.granted_scopes;

  return {
    granted: true,
    granted_at: consent.properties?.granted_at ?? null,
    granted_scopes: Array.isArray(scopes)
      ? (scopes as string[])
      : [...EXTENSION_CAPTURE_CONSENT_SCOPES],
    revocable: true,
  };
}

/**
 * Write a fresh granted `linkedin_extension_capture` Consent entity.
 *
 * CALL THIS ONLY FROM AN EXPLICIT USER ACTION IN THE APP. There is no lazy /
 * implicit / on-first-use path to this function, by design.
 *
 * Any previously granted consent of this type is revoked first, so exactly one
 * row is ever "the current grant" and the revoked ones remain as audit history.
 */
export async function grantExtensionCaptureConsent(
  entityService: EntityService,
  grantedAt: Date = new Date()
): Promise<void> {
  await revokeExtensionCaptureConsent(entityService);

  await entityService.createEntity('Consent', {
    consent_type: EXTENSION_CAPTURE_CONSENT_TYPE,
    granted: true,
    purpose: EXTENSION_CAPTURE_CONSENT_PURPOSE,
    granted_scopes: [...EXTENSION_CAPTURE_CONSENT_SCOPES],
    granted_at: grantedAt,
    revocable: true,
  });
}

/**
 * Mark all granted `linkedin_extension_capture` consents as revoked. NEVER
 * touches `linkedin_dma` or `linkedin_integration` consents.
 */
export async function revokeExtensionCaptureConsent(
  entityService: EntityService
): Promise<void> {
  let consents;
  try {
    consents = await entityService.queryEntities({
      type: 'Consent',
      properties: {
        consent_type: EXTENSION_CAPTURE_CONSENT_TYPE,
        granted: true,
      },
    });
  } catch (error) {
    logger.error('Failed to query LinkedIn extension capture consents', {
      error: error instanceof Error ? error.message : String(error),
    });
    return;
  }

  if (!consents?.success || !consents.data) {
    return;
  }

  for (const consent of consents.data.entities) {
    try {
      await entityService.updateEntity(consent.id, {
        granted: false,
        revoked_at: new Date(),
      });
    } catch (error) {
      logger.error('Failed to revoke LinkedIn extension capture consent', {
        consent_id: consent.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

/**
 * Warm, synchronously-readable consent gate for the local HTTP server.
 *
 * `routeLinkedinApi` writes its response inline and cannot await, so — exactly
 * like the trust-on-first-use pin list (see `LinkedinApiHandlers.
 * getApprovedExtensionIds`) — the authoritative value lives in the Consent
 * entity and a warm boolean is kept here for the router to read.
 *
 * The cache starts `false` and is only ever raised by `hydrate()` finding a
 * stored grant, or by `grant()` (an explicit user action). Nothing in the
 * request path can raise it.
 */
export class ExtensionCaptureConsentGate {
  private granted = false;

  constructor(private readonly entityService: EntityService) {}

  /**
   * Load the stored consent into the warm cache. READ-ONLY: on any failure the
   * cache stays/goes `false` (fail closed) — it never writes a consent record
   * to "initialize" one.
   */
  async hydrate(): Promise<void> {
    const snapshot = await getExtensionCaptureConsent(this.entityService);
    this.granted = snapshot?.granted === true;
  }

  /** Synchronous read for the HTTP router. Never writes. */
  isGranted(): boolean {
    return this.granted;
  }

  /**
   * Record an explicit in-app grant. The ONLY path that writes
   * `granted: true`.
   */
  async grant(): Promise<void> {
    await grantExtensionCaptureConsent(this.entityService);
    this.granted = true;
    logger.info('LinkedIn extension capture consent granted by the user');
  }

  /** Record an explicit in-app revocation and re-close the gate. */
  async revoke(): Promise<void> {
    await revokeExtensionCaptureConsent(this.entityService);
    this.granted = false;
    logger.info('LinkedIn extension capture consent revoked by the user');
  }

  /** Full snapshot for the settings UI. Pure read. */
  async snapshot(): Promise<ExtensionCaptureConsentSnapshot> {
    const stored = await getExtensionCaptureConsent(this.entityService);
    // Keep the warm cache honest with the store on every status read.
    this.granted = stored?.granted === true;
    return (
      stored ?? {
        granted: false,
        granted_at: null,
        granted_scopes: [...EXTENSION_CAPTURE_CONSENT_SCOPES],
        revocable: true,
      }
    );
  }

  /** Drop the warm value (plugin unload). Fails closed on the way out. */
  reset(): void {
    this.granted = false;
  }
}

const GetConsentSchema = z.object({});
const SetConsentSchema = z.object({ granted: z.boolean() }).strict();

/**
 * Register the two IPC channels backing the in-app opt-in row.
 * Returns the registered channel names so `LinkedInPlugin.onUnload` can
 * unregister them alongside the rest.
 */
export function registerExtensionCaptureConsentHandlers(
  factory: IPCHandlerFactory,
  gate: ExtensionCaptureConsentGate
): string[] {
  const registeredChannels: string[] = [];
  const reg = <TParams, TResult>(
    config: IPCHandlerConfig<TParams, TResult>
  ): void => {
    factory.register(config);
    registeredChannels.push(config.channel);
  };

  reg({
    channel: 'linkedin:getExtensionCaptureConsent',
    schema: GetConsentSchema,
    rateLimit: { maxRequests: 60, windowMs: 60000 },
    handler: async () => {
      const snapshot = await gate.snapshot();
      return { success: true, data: snapshot };
    },
  });

  reg({
    channel: 'linkedin:setExtensionCaptureConsent',
    schema: SetConsentSchema,
    rateLimit: { maxRequests: 20, windowMs: 60000 },
    handler: async (params: { granted: boolean }) => {
      if (params.granted) {
        await gate.grant();
      } else {
        await gate.revoke();
      }
      const snapshot = await gate.snapshot();
      return { success: true, data: snapshot };
    },
  });

  return registeredChannels;
}
