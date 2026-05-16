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

/**
 * Local-model download progress payload. Mirrors Transformers.js
 * `progress_callback` shape with a small set of lifecycle statuses layered
 * on top:
 *   - 'initiate' — backend just started the download
 *   - 'download' / 'progress' — chunks streaming (from Transformers.js)
 *   - 'done' — a file finished downloading
 *   - 'ready' — the pipeline is fully constructed and usable
 *   - 'error' — something failed; no further progress will be emitted
 */
export interface LocalModelDownloadProgressPayload {
  status: 'initiate' | 'download' | 'progress' | 'done' | 'ready' | 'error';
  file?: string;
  /** 0–100. Present on 'progress'/'download' events from Transformers.js. */
  progress?: number;
  loaded?: number;
  total?: number;
  modelId?: string;
  error?: string;
}

export interface AIEvents {
  'hardware-recommendation': HardwareRecommendationPayload;
  localModelDownloadProgress: LocalModelDownloadProgressPayload;
}
