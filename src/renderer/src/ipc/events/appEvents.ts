// SPDX-License-Identifier: EUPL-1.2

/**
 * App-level event payloads (top-level channels, no prefix).
 */
export interface AppEvents {
  'services-ready': undefined;
  'app:networkStatusChanged': {
    is_online: boolean;
  };
}
