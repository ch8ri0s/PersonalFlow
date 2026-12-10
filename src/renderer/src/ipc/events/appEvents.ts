// SPDX-License-Identifier: EUPL-1.2

/**
 * App-level event payloads (top-level channels, no prefix).
 */
export interface AppEvents {
  'services-ready': undefined;
  'app:networkStatusChanged': {
    is_online: boolean;
  };
  /** Story 70.6: the tray's Agent Activity entry (no payload). */
  'app:open-agent-activity': undefined;
  /** Story 71.9: a pending host's first-call notice (no payload). */
  'app:open-agent-access': undefined;
  /** Story 71.6: the auditor wrote an agent call row (no payload). */
  'app:agent-activity-recorded': undefined;
  /** Story 92.7: an Assistant Host grant changed (no payload). */
  'app:agent-host-grants-changed': undefined;
}
