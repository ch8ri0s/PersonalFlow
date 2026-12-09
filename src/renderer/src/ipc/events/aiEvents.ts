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

/** The eight local AI states (Story 91.2, FR-L18). */
export type LocalAIState =
  | 'os_unsupported'
  | 'below_memory_floor'
  | 'not_installed'
  | 'not_running'
  | 'ollama_outdated'
  | 'model_missing'
  | 'other_model_available'
  | 'ready';

/**
 * The local AI status as the renderer sees it (camelCase). Same shape for
 * the `ai:getLocalAIStatus` result and the `ai:localAIStatusChanged`
 * payload: both clients convert the main process's snake_case keys.
 */
export interface LocalAIStatus {
  state: LocalAIState;
  /** Model in use when `ready`; the required tag otherwise. */
  model: string;
  /** Set only for `other_model_available`. */
  foundModel: string | null;
  ollamaVersion: string | null;
  minVersion: string;
  totalMemoryGb: number;
  memoryFloorGb: number;
  baseUrl: string;
  /** Present when `OLLAMA_HOST` was set but ignored (not a loopback host…). */
  hostOverrideIgnored: {
    value: string;
    reason:
      | 'not_loopback'
      | 'unsupported_scheme'
      | 'has_path'
      | 'invalid_port'
      | 'unparseable';
  } | null;
  checkedAt: string;
}

/**
 * Local AI status events (prefix 'ai', camelCase payloads). Kept apart from
 * {@link AIEvents}, whose existing payloads stay snake_case.
 */
export interface LocalAIStatusEvents {
  localAIStatusChanged: LocalAIStatus;
}

export interface AIEvents {
  'hardware-recommendation': HardwareRecommendationPayload;
  localModelDownloadProgress: LocalModelDownloadProgressPayload;
}
