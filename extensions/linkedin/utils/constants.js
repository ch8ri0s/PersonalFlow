// extensions/linkedin/utils/constants.js
export const DEFAULT_PORT = 8080;
export const FALLBACK_PORTS = [8080, 8081, 8082];
export const API_BASE_PATH = '/api/linkedin';
export const DEEP_LINK_SCHEME = 'com.personalflow.app';
export const HEALTH_TIMEOUT_MS = 3000;
export const REQUEST_TIMEOUT_MS = 5000;
export const MAX_QUEUE_SIZE = 100;
export const COUNTER_WINDOW = 50;
/**
 * Story 57.2 — connectivity backoff for the periodic health/diagnostics
 * alarm. When PersonalFLOW isn't running, every tick otherwise walks all
 * FALLBACK_PORTS with a HEALTH_TIMEOUT_MS timeout each, keeping the MV3
 * service worker permanently warm for an idle browser. After a failure we
 * skip ticks for an exponentially growing delay, capped here, and reset on
 * the first success.
 */
export const HEALTH_BACKOFF_BASE_MS = 60_000; // one alarm period
export const HEALTH_BACKOFF_MAX_MS = 15 * 60_000; // ~15 minutes

export const STORAGE_KEYS = {
  PORT: 'pf_port',
  QUEUE: 'pf_offline_queue',
  AUTO_TAG: 'pf_auto_tag',
  DEFAULT_TAG: 'pf_default_tag',
  AUTH_TOKEN: 'pf_auth_token',
  CAPTURE_COUNTERS: 'pf_capture_counters',
  QUEUE_OVERFLOW: 'pf_queue_overflow',
  // Fingerprint of the last diagnostics snapshot successfully accepted by
  // the app — lets an unchanged snapshot skip the whole push (Story 57.2).
  DIAGNOSTICS_FINGERPRINT: 'pf_diagnostics_fingerprint',
  // { failures, nextAttemptAt } connectivity backoff state (Story 57.2).
  HEALTH_BACKOFF: 'pf_health_backoff',
};
