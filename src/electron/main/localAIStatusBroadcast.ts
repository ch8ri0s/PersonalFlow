// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.2: tell the renderer the local AI status changed (state, model
 * or found model), with the new status as payload. Fire and forget; never
 * throws. The renderer's event client converts the payload to camelCase.
 */
import { LOCAL_AI_STATUS_CHANGED_EVENT } from '../../shared/ipcChannelAllowlist';
import { getMainWindow } from '../windowManager';
import { logger } from '../../utils/logger';
import type { LocalAIStatus } from '../../services/ai/LocalAIStatusService';

export function broadcastLocalAIStatusChanged(status: LocalAIStatus): void {
  const window = getMainWindow();
  if (!window || window.isDestroyed()) return;
  try {
    window.webContents.send(LOCAL_AI_STATUS_CHANGED_EVENT, status);
  } catch (error) {
    logger.warn('Local AI status broadcast failed', {
      error: error instanceof Error ? error.name : typeof error,
    });
  }
}
