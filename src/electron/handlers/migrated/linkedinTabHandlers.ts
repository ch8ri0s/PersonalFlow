// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedIn Tab IPC Handlers (Story 44.1; Story 44.2 extended `attach`)
 *
 * Provides the `kg:linkedin-tab:*` channels that drive the embedded
 * LinkedIn `WebContentsView` from the renderer. Intentionally NOT part
 * of the LinkedIn plugin (Epic 35) — this is a user-facing browser
 * surface, not a data integration. See the story spec's Architecture
 * Decision section for rationale.
 */
import type { BrowserWindow, Rectangle } from 'electron';
import type { IPCHandlerFactory } from '../ipcHandlerFactory';
import type { LinkedInTabBrowserService } from '../../services/linkedinTabBrowserService';
import { schemas } from '../../validation/schemas';
import { logger } from '../../../utils/logger';
import {
  CONTACT_NOT_FOUND,
  readCurrentEmployment,
  resolveLinkedInNavigationTarget,
  type ContactRelationsLookupLike,
  type EntityLookupLike,
} from '../../services/linkedinTabContactResolver';
import {
  applyProfileDiff,
  computeProfileDiff,
  type ApplyDiffDeps,
  type EntityWriteServiceLike,
  type LinkedInDiffEntry,
  type ObservationWriteLike,
  type RelationshipServiceLike,
  type StoredContactScalars,
  type TransactionLike,
} from '../../services/linkedinTabDiff';

/**
 * Extract `headline` + `location` from a contact entity's
 * `properties` for Story 44.4's expanded diff. Centralised here so
 * `kg:linkedin-tab:check-updates` and any future diff-style handler
 * see the same field shape — `null` when the property is missing or
 * not a string.
 */
function readContactScalars(
  properties: Record<string, unknown> | null | undefined
): StoredContactScalars {
  const headlineRaw = properties?.headline;
  const locationRaw = properties?.location;
  return {
    headline: typeof headlineRaw === 'string' ? headlineRaw : null,
    location: typeof locationRaw === 'string' ? locationRaw : null,
  };
}
import type { ServiceResult } from '../../../utils/ServiceResultBuilder';
import { broadcastKgChange } from '../utils/kgChangeBroadcast';
import { LINKEDIN_TAB_KEY_FORWARDED_EVENT } from '../../../shared/linkedinTabKeyForwarding';

/**
 * Renderer-bound event channel: notifies the renderer that a sign-in was
 * detected (so it can swap from the empty state to the connected state
 * and write the `linkedin_session_connected_at` setting).
 */
const SIGN_IN_DETECTED_EVENT = 'linkedin-tab:sign-in-detected';

/**
 * Renderer-bound event channel: forwards `did-navigate` /
 * `did-navigate-in-page` URLs out of the embedded view so the renderer
 * can render its current-URL indicator and gate the Save URL button
 * (Story 44.2 AC4 / AC5).
 */
const NAVIGATION_EVENT = 'linkedin-tab:navigation';

/**
 * Story 87.12 — renderer-bound event channel: the embedded view's
 * `before-input-event` filter forwards Esc, ⌘K and ⌘⇧A here after the
 * service refocused the app webContents. Payload `{ key }`.
 */
const KEY_FORWARDED_EVENT = LINKEDIN_TAB_KEY_FORWARDED_EVENT;

/**
 * Narrow services surface for the LinkedIn tab handlers.
 *
 * Mirrors the `ContactDetailHandlerServices` shape — `any | null` for
 * the entity service keeps consistency with the rest of the Phase 3.1
 * narrow-interface migration. The hydration service is optional in
 * practice; without it the contact-resolver skips the current-employment
 * lookup and falls back to a name-only search query.
 */
/**
 * P3 — narrow AI-enrich surface. The runtime value is the canonical
 * IntelligenceServiceFacade; this lists only what the enrich handler calls.
 */
export interface LinkedInEnrichLike {
  enrichLinkedInProfile(input: {
    visibleText: string;
    voyagerJson?: unknown;
    profileUrl?: string;
  }): Promise<{
    success: boolean;
    data?: unknown;
    error?: string;
    detail?: string;
    provider?: string | null;
  }>;
}

export interface LinkedInTabHandlerServices {
  /**
   * Entity-lookup surface, narrowed to exactly what the resolver needs.
   * The runtime value is the canonical `EntityServiceFacade`; `unknown`
   * casts removed (patch from code review — P3). `null` is honoured
   * when the service has not finished initializing.
   */
  kgEntityService: EntityLookupLike | null;
  contactHydrationService: ContactRelationsLookupLike | null;
  /**
   * Story 44.3 — services needed for the opt-in diff + apply flow. All
   * `| null` for graceful boot-time gating; the channels return a clear
   * `LINKEDIN_TAB_SERVICE_UNAVAILABLE` error when any of these is
   * missing at handler-fire time.
   */
  kgEntityWriteService: EntityWriteServiceLike | null;
  kgRelationshipService: RelationshipServiceLike | null;
  observationRepository: ObservationWriteLike | null;
  transactionManager: TransactionLike | null;
  /**
   * P3 — AI enrichment surface (LLM-assisted rich profile extraction).
   * Runtime value is the canonical IntelligenceServiceFacade. `null` gates
   * the `enrich` channel gracefully when intelligence isn't ready.
   */
  kgIntelligenceService: LinkedInEnrichLike | null;
}

/** `kg:linkedin-tab:focus` (Story 87.12): focus the attached tab. */
function focusLinkedInTab(
  service: Pick<LinkedInTabBrowserService, 'focus'>
): ServiceResult<null> {
  try {
    service.focus();
    return { success: true, data: null };
  } catch (error) {
    if ((error as Error)?.message === 'NOT_ATTACHED') {
      return { success: false, error: 'NOT_ATTACHED' };
    }
    // The raw cause stays in the main-side log; the renderer gets a
    // stable code.
    logger.error('kg:linkedin-tab:focus failed', error as Error);
    return { success: false, error: 'LINKEDIN_TAB_FOCUS_FAILED' };
  }
}

/**
 * Register `kg:linkedin-tab:*` handlers. The service is owned by the
 * caller; this function only wires IPC channels and forwards events.
 */
export function registerLinkedInTabHandlers(
  factory: IPCHandlerFactory,
  service: LinkedInTabBrowserService,
  mainWindow: BrowserWindow,
  services: LinkedInTabHandlerServices
): void {
  // Forward sign-in detections from the service to the renderer.
  service.on('sign-in-detected', ({ url }) => {
    if (mainWindow.isDestroyed()) {
      return;
    }
    try {
      mainWindow.webContents.send(SIGN_IN_DETECTED_EVENT, { url });
    } catch (error) {
      logger.warn('linkedin-tab: failed to forward sign-in event', {
        error: (error as Error).message,
      });
    }
  });

  // Story 44.2: forward navigation events so the renderer can update its
  // current-URL indicator + Save URL button gate.
  service.on('navigation', ({ url, isInPage }) => {
    if (mainWindow.isDestroyed()) {
      return;
    }
    try {
      mainWindow.webContents.send(NAVIGATION_EVENT, { url, isInPage });
    } catch (error) {
      logger.warn('linkedin-tab: failed to forward navigation event', {
        error: (error as Error).message,
      });
    }
  });

  // Story 87.12: forward the three app shortcuts typed inside the view.
  service.on('key-forwarded', ({ key }) => {
    if (mainWindow.isDestroyed()) {
      return;
    }
    try {
      mainWindow.webContents.send(KEY_FORWARDED_EVENT, { key });
    } catch (error) {
      logger.warn('linkedin-tab: failed to forward key event', {
        error: (error as Error).message,
      });
    }
  });

  // ===== kg:linkedin-tab:attach =====
  factory.register<
    { contactId: string; bounds: Rectangle },
    { isSignedIn: boolean; currentUrl: string | null }
  >({
    channel: 'kg:linkedin-tab:attach',
    schema: schemas.linkedInTab.attach,
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
    handler: async (params) => {
      try {
        await service.attach(mainWindow, params.bounds);
        const isSignedIn = await service.isSignedIn();

        // Story 44.2: when signed in, resolve the contact's preferred
        // LinkedIn target (stored URL or people-search) and navigate
        // before reporting `currentUrl` back. Skipped when signed-out
        // (the view is at /login and the renderer drives the connect
        // flow itself).
        if (isSignedIn && services.kgEntityService) {
          const target = await resolveLinkedInNavigationTarget(
            params.contactId,
            {
              entityService: services.kgEntityService,
              hydrationService: services.contactHydrationService,
            }
          );
          if (target === null) {
            return { success: false, error: CONTACT_NOT_FOUND };
          }
          await service.navigateToContactProfile(target);
        }

        const currentUrl = service.getCurrentUrl();

        // If already signed in on attach, notify the renderer so the
        // empty state is bypassed (AC3 / AC6 of 44.1).
        if (isSignedIn && !mainWindow.isDestroyed()) {
          try {
            mainWindow.webContents.send(SIGN_IN_DETECTED_EVENT, {
              url: currentUrl ?? '',
            });
          } catch (error) {
            // Non-fatal — renderer will reconcile via the status check.
            logger.debug('linkedin-tab: attach-time sign-in dispatch failed', {
              error: (error as Error).message,
            });
          }
        }

        return { success: true, data: { isSignedIn, currentUrl } };
      } catch (error) {
        const message = (error as Error).message ?? 'Failed to attach';
        logger.error('kg:linkedin-tab:attach failed', error as Error);
        return { success: false, error: message };
      }
    },
  });

  // ===== kg:linkedin-tab:detach =====
  factory.register<Record<string, never>, null>({
    channel: 'kg:linkedin-tab:detach',
    schema: schemas.linkedInTab.detach,
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
    handler: async () => {
      try {
        service.detach();
        return { success: true, data: null };
      } catch (error) {
        const message = (error as Error).message ?? 'Failed to detach';
        logger.error('kg:linkedin-tab:detach failed', error as Error);
        return { success: false, error: message };
      }
    },
  });

  // ===== kg:linkedin-tab:focus ===== (Story 87.12)
  factory.register<Record<string, never>, null>({
    channel: 'kg:linkedin-tab:focus',
    schema: schemas.linkedInTab.focus,
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
    // `focus()` is synchronous: resolve its result rather than an async
    // function with nothing to await.
    handler: () => Promise.resolve(focusLinkedInTab(service)),
  });

  // ===== kg:linkedin-tab:destroy =====
  factory.register<Record<string, never>, null>({
    channel: 'kg:linkedin-tab:destroy',
    schema: schemas.linkedInTab.destroy,
    rateLimit: { maxRequests: 60, windowMs: 60_000 },
    handler: async () => {
      try {
        service.destroy();
        return { success: true, data: null };
      } catch (error) {
        const message = (error as Error).message ?? 'Failed to destroy';
        logger.error('kg:linkedin-tab:destroy failed', error as Error);
        return { success: false, error: message };
      }
    },
  });

  // ===== kg:linkedin-tab:status =====
  factory.register<
    Record<string, never>,
    { isSignedIn: boolean; currentUrl: string | null }
  >({
    channel: 'kg:linkedin-tab:status',
    schema: schemas.linkedInTab.status,
    rateLimit: { maxRequests: 120, windowMs: 60_000 },
    handler: async () => {
      try {
        const isSignedIn = await service.isSignedIn();
        const currentUrl = service.getCurrentUrl();
        return { success: true, data: { isSignedIn, currentUrl } };
      } catch (error) {
        const message = (error as Error).message ?? 'Failed to read status';
        logger.error('kg:linkedin-tab:status failed', error as Error);
        return { success: false, error: message };
      }
    },
  });

  // ===== kg:linkedin-tab:sign-out =====
  factory.register<Record<string, never>, null>({
    channel: 'kg:linkedin-tab:sign-out',
    schema: schemas.linkedInTab.signOut,
    rateLimit: { maxRequests: 10, windowMs: 60_000 },
    handler: async () => {
      try {
        await service.signOut();
        // Per story spec: removal of `linkedin_session_connected_at`
        // is the renderer's responsibility (loose coupling — the
        // renderer routes the cleanup through the existing
        // `kg:settings:delete` channel rather than this handler
        // reaching into the settings service directly).
        return { success: true, data: null };
      } catch (error) {
        const message = (error as Error).message ?? 'Failed to sign out';
        logger.error('kg:linkedin-tab:sign-out failed', error as Error);
        return { success: false, error: message };
      }
    },
  });

  // ===== kg:linkedin-tab:resize =====
  factory.register<{ bounds: Rectangle }, null>({
    channel: 'kg:linkedin-tab:resize',
    schema: schemas.linkedInTab.resize,
    rateLimit: { maxRequests: 240, windowMs: 60_000 },
    handler: async (params) => {
      try {
        service.setBounds(params.bounds);
        return { success: true, data: null };
      } catch (error) {
        const message = (error as Error).message ?? 'Failed to resize';
        logger.error('kg:linkedin-tab:resize failed', error as Error);
        return { success: false, error: message };
      }
    },
  });

  // ===== kg:linkedin-tab:navigate-search ===== (Story 44.2 Task 4.4)
  factory.register<{ contactId: string }, null>({
    channel: 'kg:linkedin-tab:navigate-search',
    schema: schemas.linkedInTab.navigateSearch,
    // Code-review patch P12: tightened from 30 → 10 per minute.
    // User-driven action; 10 explicit clicks/min is generous and reduces
    // anti-bot risk if a renderer retry loop ever misbehaves.
    rateLimit: { maxRequests: 10, windowMs: 60_000 },
    handler: async (params) => {
      try {
        if (!services.kgEntityService) {
          return { success: false, error: 'Entity service unavailable' };
        }
        // forceSearch:true bypasses the stored-URL branch — "Search
        // instead" is the user's explicit override of any saved URL.
        const target = await resolveLinkedInNavigationTarget(
          params.contactId,
          {
            entityService: services.kgEntityService as EntityLookupLike,
            hydrationService: services.contactHydrationService,
          },
          { forceSearch: true }
        );
        if (target === null) {
          return { success: false, error: CONTACT_NOT_FOUND };
        }
        await service.navigateToContactProfile(target);
        return { success: true, data: null };
      } catch (error) {
        // Code-review patch P4: normalize internal errors so the
        // renderer maps to a single i18n string. Raw cause is logged
        // main-side only.
        logger.error('kg:linkedin-tab:navigate-search failed', error as Error);
        return { success: false, error: 'LINKEDIN_TAB_NAVIGATE_FAILED' };
      }
    },
  });

  // ===== kg:linkedin-tab:check-updates ===== (Story 44.3)
  factory.register<
    { contactId: string },
    {
      diff: LinkedInDiffEntry[];
      diagnostic?: {
        url: string;
        fields: {
          company: boolean;
          jobTitle: boolean;
          headline: boolean;
          location: boolean;
        };
        timestamp: string;
      };
    }
  >({
    channel: 'kg:linkedin-tab:check-updates',
    schema: schemas.linkedInTab.checkUpdates,
    rateLimit: { maxRequests: 10, windowMs: 60_000 },
    handler: async ({ contactId }) => {
      if (!services.kgEntityService || !services.kgRelationshipService) {
        return { success: false, error: 'LINKEDIN_TAB_SERVICE_UNAVAILABLE' };
      }
      try {
        const linkedin = await service.readProfileFields();
        // Story 44.4: selector-failure check now covers all 4 fields —
        // when every selector misses, surface the AC3 inline error.
        // Also attach a diagnostic payload (current URL + per-field hits)
        // so the renderer can render actionable info and the user can
        // copy it for stale-selector triage.
        if (
          linkedin.company === null &&
          linkedin.jobTitle === null &&
          linkedin.headline === null &&
          linkedin.location === null
        ) {
          const url = service.getCurrentUrl() ?? '';
          logger.warn('LinkedInTab.checkUpdates: all selectors missed', {
            url,
          });
          return {
            success: false,
            error: 'LINKEDIN_TAB_SELECTOR_FAILURE',
            data: {
              diff: [],
              diagnostic: {
                url,
                fields: {
                  company: false,
                  jobTitle: false,
                  headline: false,
                  location: false,
                },
                timestamp: new Date().toISOString(),
              },
            },
          };
        }
        const current = await readCurrentEmployment(contactId, {
          entityService: services.kgEntityService,
          relationService: services.kgRelationshipService,
        });
        // Story 44.4: also fetch the contact entity to read its
        // stored headline + location for the diff comparison. These
        // live on the entity's `properties`, not on the works_at
        // relation.
        const contactResult =
          await services.kgEntityService.getEntity(contactId);
        const storedContact = contactResult.success
          ? readContactScalars(contactResult.data?.properties)
          : null;
        const diff = computeProfileDiff({
          linkedin,
          stored: current,
          storedContact,
        });
        return { success: true, data: { diff } };
      } catch (error) {
        logger.error('kg:linkedin-tab:check-updates failed', error as Error);
        return { success: false, error: 'LINKEDIN_TAB_CHECK_UPDATES_FAILED' };
      }
    },
  });

  // ===== kg:linkedin-tab:enrich ===== (P3 — LLM-assisted rich extraction)
  factory.register<
    { contactId: string },
    { profile: unknown; provider?: string | null }
  >({
    channel: 'kg:linkedin-tab:enrich',
    schema: schemas.linkedInTab.enrich,
    rateLimit: { maxRequests: 10, windowMs: 60_000 },
    handler: async () => {
      if (!services.kgIntelligenceService) {
        return { success: false, error: 'LINKEDIN_TAB_SERVICE_UNAVAILABLE' };
      }
      try {
        // Capture the whole-profile text blob from the open page (same
        // ISOLATED-world boundary as the field read), then run the LLM
        // enricher via the intelligence facade (routing follows ai.mode).
        const visibleText = await service.readProfileContentBlob();
        if (!visibleText) {
          return { success: false, error: 'LINKEDIN_TAB_SELECTOR_FAILURE' };
        }
        const profileUrl = service.getCurrentUrl() ?? undefined;
        const result =
          await services.kgIntelligenceService.enrichLinkedInProfile({
            visibleText,
            profileUrl,
          });
        if (!result.success) {
          return {
            success: false,
            error: 'LINKEDIN_TAB_ENRICH_FAILED',
            data: { profile: null, provider: result.provider ?? null },
          };
        }
        return {
          success: true,
          data: {
            profile: result.data ?? null,
            provider: result.provider ?? null,
          },
        };
      } catch (error) {
        logger.error('kg:linkedin-tab:enrich failed', error as Error);
        return { success: false, error: 'LINKEDIN_TAB_ENRICH_FAILED' };
      }
    },
  });

  // ===== kg:linkedin-tab:apply-diff ===== (Story 44.3 + 44.4)
  factory.register<
    {
      contactId: string;
      applyCompany?: string;
      applyJobTitle?: string;
      // Story 44.4 — contact-entity scalars.
      applyHeadline?: string;
      applyLocation?: string;
    },
    {
      observationsCreated: number;
      relationsChanged: number;
      noChangesRecorded: boolean;
    }
  >({
    channel: 'kg:linkedin-tab:apply-diff',
    schema: schemas.linkedInTab.applyDiff,
    rateLimit: { maxRequests: 10, windowMs: 60_000 },
    handler: async (params) => {
      if (
        !services.kgEntityWriteService ||
        !services.kgRelationshipService ||
        !services.observationRepository ||
        !services.transactionManager
      ) {
        return { success: false, error: 'LINKEDIN_TAB_SERVICE_UNAVAILABLE' };
      }
      const deps: ApplyDiffDeps = {
        entityService: services.kgEntityWriteService,
        relationService: services.kgRelationshipService,
        observationRepository: services.observationRepository,
        transactionManager: services.transactionManager,
      };
      const result = await applyProfileDiff(
        {
          contactId: params.contactId,
          applyCompany: params.applyCompany,
          applyJobTitle: params.applyJobTitle,
          applyHeadline: params.applyHeadline,
          applyLocation: params.applyLocation,
        },
        deps
      );
      // Broadcast kg:change after a successful apply so renderer live
      // views refresh. Uses the shared helper so payload field names
      // stay in sync with the canonical `Change` shape — earlier this
      // site used `action` instead of the canonical `operation`, which
      // the renderer silently ignored.
      if (result.success) {
        broadcastKgChange({
          entityType: 'Contact',
          operation: 'updated',
          entityId: params.contactId,
        });
      }
      return result;
    },
  });

  logger.info('LinkedIn tab handlers registered with factory pattern');
}
