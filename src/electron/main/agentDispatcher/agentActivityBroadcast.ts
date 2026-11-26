// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.6: tell the renderer an agent call row was just written, so an
 * open Agent Activity panel reloads its first page while it is shown (a
 * later page is left alone until the user navigates) and a refused call
 * shows within a second, without polling. No payload: the panel re-reads the
 * audit log through its own reader. Fire and forget; never throws.
 */
import { AGENT_ACTIVITY_RECORDED_EVENT } from '../../../shared/ipcChannelAllowlist';
import { getMainWindow } from '../../windowManager';
import { logger } from '../../../utils/logger';

export function broadcastAgentActivityRecorded(): void {
  const window = getMainWindow();
  if (!window || window.isDestroyed()) return;
  try {
    window.webContents.send(AGENT_ACTIVITY_RECORDED_EVENT);
  } catch (error) {
    logger.warn('Agent activity broadcast failed', {
      error: error instanceof Error ? error.name : typeof error,
    });
  }
}
