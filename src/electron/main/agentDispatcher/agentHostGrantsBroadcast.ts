// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.7: tell the renderer an Assistant Host grant just changed (a
 * first call's pending row, an approval, an Ignore, any committed write), so
 * an open copyable setup and the Settings host matrix re-read the grants
 * live. No payload: each view re-reads through `listAgentHostGrants`. Fire
 * and forget; never throws.
 *
 * Not the activity event: a refused call goes through the refusal
 * coalescer, so `app:agent-activity-recorded` can lag; the grant service's
 * `onChange` fires right after the write committed.
 */
import { AGENT_HOST_GRANTS_CHANGED_EVENT } from '../../../shared/ipcChannelAllowlist';
import { getMainWindow } from '../../windowManager';
import { logger } from '../../../utils/logger';

export function broadcastAgentHostGrantsChanged(): void {
  const window = getMainWindow();
  if (!window || window.isDestroyed()) return;
  try {
    window.webContents.send(AGENT_HOST_GRANTS_CHANGED_EVENT);
  } catch (error) {
    logger.warn('Agent host grants broadcast failed', {
      error: error instanceof Error ? error.name : typeof error,
    });
  }
}
