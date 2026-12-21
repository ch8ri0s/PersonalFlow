// SPDX-License-Identifier: EUPL-1.2

/**
 * AI event payloads (prefix 'ai').
 */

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
