// SPDX-License-Identifier: EUPL-1.2
/**
 * useHardwareRecommendation Hook
 *
 * Listens for hardware recommendation events from the main process
 * and provides state for the recommendation banner.
 */

import { useState, useEffect, useCallback } from 'react';
import { aiClient } from '../../ipc/clients';

export interface HardwareProfileData {
  totalRamGb: number;
  cpuArch: string;
  cpuModel: string;
  cpuCores: number;
  platform: string;
  isAppleSilicon: boolean;
  gpu: {
    available: boolean;
    vendor: string | null;
    device: string | null;
    isDiscrete: boolean;
  } | null;
  verdict: 'local-capable' | 'ollama-recommended' | 'ai-limited';
  verdictReason: string;
  checkedAt: string;
}

interface UseHardwareRecommendationResult {
  /** The hardware profile, if an ollama-recommended verdict was received */
  profile: HardwareProfileData | null;
  /** Whether the recommendation banner should be shown */
  showRecommendation: boolean;
  /** Dismiss the recommendation banner */
  dismiss: () => void;
}

const DISMISS_KEY = 'pf-hardware-recommendation-dismissed';

export function transformBackendProfile(data: any): HardwareProfileData {
  return {
    totalRamGb: data.total_ram_gb ?? data.totalRamGb,
    cpuArch: data.cpu_arch ?? data.cpuArch,
    cpuModel: data.cpu_model ?? data.cpuModel,
    cpuCores: data.cpu_cores ?? data.cpuCores,
    platform: data.platform,
    isAppleSilicon: data.is_apple_silicon ?? data.isAppleSilicon,
    gpu: data.gpu
      ? {
          available: data.gpu.available,
          vendor: data.gpu.vendor,
          device: data.gpu.device,
          isDiscrete: data.gpu.is_discrete ?? data.gpu.isDiscrete,
        }
      : null,
    verdict: data.verdict,
    verdictReason: data.verdict_reason ?? data.verdictReason,
    checkedAt: data.checked_at ?? data.checkedAt,
  };
}

export function useHardwareRecommendation(): UseHardwareRecommendationResult {
  const [profile, setProfile] = useState<HardwareProfileData | null>(null);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return globalThis.sessionStorage?.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    let isMounted = true;

    // Listen for live IPC events. window.kg.on may return undefined if the
    // channel is not in the preload allowlist — guard the cleanup.
    const unsubscribe = window.kg.on(
      'ai:hardware-recommendation',
      (data: any) => {
        if (!isMounted) return;
        setProfile(transformBackendProfile(data));
      }
    );

    // Poll for pending recommendation (P-3: event may have fired before mount)
    aiClient
      .getPendingHardwareRecommendation()
      .then((result: any) => {
        if (!isMounted) return;
        if (result?.success && result.data) {
          setProfile(transformBackendProfile(result.data));
        }
      })
      .catch(() => {
        // Ignore — non-critical
      });

    return () => {
      isMounted = false;
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, []);

  const dismiss = useCallback(() => {
    setDismissed(true);
    try {
      globalThis.sessionStorage?.setItem(DISMISS_KEY, '1');
    } catch {
      // sessionStorage may be unavailable
    }
  }, []);

  return {
    profile,
    showRecommendation: profile !== null && !dismissed,
    dismiss,
  };
}
