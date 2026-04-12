// SPDX-License-Identifier: EUPL-1.2

/**
 * AI event payloads.
 * Channel prefix: 'ai' → 'ai:hardware-recommendation'
 */
export interface HardwareRecommendationPayload {
  total_ram_gb: number;
  cpu_arch: string;
  cpu_model: string;
  cpu_cores: number;
  platform: string;
  is_apple_silicon: boolean;
  gpu?: {
    available: boolean;
    vendor?: string;
    device?: string;
    is_discrete: boolean;
  };
  verdict: 'local-capable' | 'ollama-recommended' | 'ai-limited';
  verdict_reason: string;
  checked_at: string;
}

export interface AIEvents {
  'hardware-recommendation': HardwareRecommendationPayload;
}
