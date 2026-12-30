// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA — consent computation and Consent entity helpers.
 *
 * Mirrors createConsentEntity/revokeConsent in
 * `../services/LinkedInService.ts` (lines ~464/475) but scoped exclusively
 * to the `linkedin_dma` consent_type — the extension's `linkedin_integration`
 * consents are never read or written here.
 */
import { logger } from '../../../utils/logger';
import type { EntityService } from '../../../services/kg/EntityService.types';
import {
  DMA_CONSENT_TYPE,
  DMA_MAX_CONSENT_LIFETIME_DAYS,
  DMA_RECONSENT_THRESHOLD_DAYS,
} from './dmaConstants';

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_LIFETIME_MS = DMA_MAX_CONSENT_LIFETIME_DAYS * DAY_MS;

export interface DmaConsentSnapshot {
  granted: boolean;
  granted_at: string | Date;
  expires_at: string | Date;
}

/**
 * Compute the DMA consent expiry as min(grantedAt + linkedInLifetimeMs,
 * grantedAt + 365d). When `linkedInLifetimeMs` is not provided, the
 * expiry is simply grantedAt + 365d.
 *
 * BLOCKED[SPIKE-LIVE-CONFIRM]: reconcile with LinkedIn's real consent lifetime once
 * the AC1 spike (docs/05-implementation/2026-07-06-linkedin-dma-spike-findings.md)
 * records it.
 */
export function computeDmaConsentExpiry(
  grantedAt: Date,
  linkedInLifetimeMs?: number
): Date {
  const maxExpiry = grantedAt.getTime() + MAX_LIFETIME_MS;
  if (linkedInLifetimeMs === undefined) {
    return new Date(maxExpiry);
  }
  const reportedExpiry = grantedAt.getTime() + linkedInLifetimeMs;
  return new Date(Math.min(maxExpiry, reportedExpiry));
}

/**
 * True when `expiresAt` is at or before `now`, or cannot be read as a date.
 * Consents written before #801 was fixed hold `{}` here; with no readable
 * expiry the consent must be renewed, never treated as current.
 */
export function isDmaConsentExpired(
  expiresAt: string | Date,
  now: Date = new Date()
): boolean {
  const expiry = new Date(expiresAt).getTime();
  return Number.isNaN(expiry) || expiry <= now.getTime();
}

/** True when `expiresAt` falls within `thresholdDays` of `now` (but hasn't
 * necessarily passed yet — callers should also check `isDmaConsentExpired`). */
export function isDmaConsentExpiringSoon(
  expiresAt: string | Date,
  now: Date = new Date(),
  thresholdDays: number = DMA_RECONSENT_THRESHOLD_DAYS
): boolean {
  const thresholdMs = thresholdDays * DAY_MS;
  const remainingMs = new Date(expiresAt).getTime() - now.getTime();
  return remainingMs <= thresholdMs;
}

export interface CreateDmaConsentOptions {
  grantedScopes: string[];
  grantedAt?: Date;
  linkedInLifetimeMs?: number;
}

/**
 * Create a fresh `linkedin_dma` Consent entity, first revoking any existing
 * granted `linkedin_dma` consents. Never touches `linkedin_integration`
 * consents (the extension's consent_type).
 */
export async function createDmaConsentEntity(
  entityService: EntityService,
  options: CreateDmaConsentOptions
): Promise<void> {
  await revokeDmaConsent(entityService);

  const grantedAt = options.grantedAt ?? new Date();
  const expiresAt = computeDmaConsentExpiry(
    grantedAt,
    options.linkedInLifetimeMs
  );

  await entityService.createEntity('Consent', {
    consent_type: DMA_CONSENT_TYPE,
    granted: true,
    purpose:
      'Access LinkedIn data via the official Member Data Portability (DMA) API for opt-in cloud-connected data portability',
    granted_scopes: options.grantedScopes,
    granted_at: grantedAt,
    expires_at: expiresAt,
    revocable: true,
  });
}

/**
 * Most recent granted `linkedin_dma` consent, or `null` when none exists.
 */
export async function getDmaConsent(
  entityService: EntityService
): Promise<DmaConsentSnapshot | null> {
  const result = await entityService.queryEntities({
    type: 'Consent',
    properties: { consent_type: DMA_CONSENT_TYPE, granted: true },
  });

  if (!result.success || !result.data || result.data.entities.length === 0) {
    return null;
  }

  // Most recent by granted_at (defensive: entities aren't guaranteed sorted).
  const sorted = [...result.data.entities].sort((a, b) => {
    const aTime = new Date(a.properties?.granted_at ?? 0).getTime();
    const bTime = new Date(b.properties?.granted_at ?? 0).getTime();
    return bTime - aTime;
  });
  const consent = sorted[0];

  return {
    granted: true,
    granted_at: consent.properties?.granted_at,
    expires_at: consent.properties?.expires_at,
  };
}

/**
 * Mark all granted `linkedin_dma` consents as revoked. NEVER touches
 * `linkedin_integration` consents (the extension's consent_type).
 */
export async function revokeDmaConsent(
  entityService: EntityService
): Promise<void> {
  const consents = await entityService.queryEntities({
    type: 'Consent',
    properties: { consent_type: DMA_CONSENT_TYPE, granted: true },
  });

  if (!consents.success || !consents.data) {
    return;
  }

  for (const consent of consents.data.entities) {
    try {
      await entityService.updateEntity(consent.id, {
        granted: false,
        revoked_at: new Date(),
      });
    } catch (error) {
      logger.error('Failed to revoke DMA consent entity', {
        consent_id: consent.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}
