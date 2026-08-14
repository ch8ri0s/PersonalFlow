// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA — geo eligibility gate.
 *
 * The DMA (Digital Markets Act) Member Data Portability API is only
 * meaningful for EEA/CH users. `checkDmaEligibility` is the MAIN-PROCESS
 * enforcement point — `LinkedInDmaService.startDmaOAuthFlow` calls it
 * before starting any OAuth flow so even a direct IPC invocation is
 * blocked for a non-attested user.
 */
import type { SettingsService } from '../../../services/kg/SettingsService';
import { DMA_ATTESTATION_SETTING_KEY } from './dmaConstants';

/**
 * Best-effort hint only: true when the system timezone starts with
 * 'Europe/'. This intentionally misses non-'Europe/' EEA zones (e.g.
 * 'Atlantic/Reykjavik' for Iceland) — it is NOT the eligibility check.
 * The actual gate is the user's explicit attestation
 * (`checkDmaEligibility`); this hint is surfaced to the UI to pre-fill
 * or nudge the attestation prompt, nothing more.
 */
export function getDmaTimezoneHint(): boolean {
  try {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return timezone.startsWith('Europe/');
  } catch {
    return false;
  }
}

export interface DmaEligibility {
  eligible: boolean;
  reason: 'attested' | 'not_attested';
  timezone_hint: boolean;
}

/**
 * Read the user's self-attested EEA/CH geo eligibility from settings.
 * This is the enforcement point — `eligible` is true iff the attestation
 * setting is exactly `true`.
 */
export async function checkDmaEligibility(
  settingsService: SettingsService
): Promise<DmaEligibility> {
  const result = await settingsService.getSetting(DMA_ATTESTATION_SETTING_KEY);
  const attested = result.success && result.data === true;

  return {
    eligible: attested,
    reason: attested ? 'attested' : 'not_attested',
    timezone_hint: getDmaTimezoneHint(),
  };
}

/** Persist the user's self-attested EEA/CH geo eligibility. */
export async function setDmaAttestation(
  settingsService: SettingsService,
  attested: boolean
): Promise<void> {
  await settingsService.setSetting({
    key: DMA_ATTESTATION_SETTING_KEY,
    value: attested,
  });
}
