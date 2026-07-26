// extensions/linkedin/utils/constants.js
export const DEFAULT_PORT = 8080;
export const FALLBACK_PORTS = [8080, 8081, 8082];
export const API_BASE_PATH = '/api/linkedin';
export const DEEP_LINK_SCHEME = 'com.personalflow.app';
export const HEALTH_TIMEOUT_MS = 3000;
export const REQUEST_TIMEOUT_MS = 5000;
export const MAX_QUEUE_SIZE = 100;
export const COUNTER_WINDOW = 50;
export const STORAGE_KEYS = {
  PORT: 'pf_port',
  QUEUE: 'pf_offline_queue',
  AUTO_TAG: 'pf_auto_tag',
  DEFAULT_TAG: 'pf_default_tag',
  AUTH_TOKEN: 'pf_auth_token',
  CAPTURE_COUNTERS: 'pf_capture_counters',
  QUEUE_OVERFLOW: 'pf_queue_overflow',
};
