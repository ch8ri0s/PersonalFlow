// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.4 — the reply to a failed chat send.
 *
 * Chat extraction of longer text calls the generation port, which fails when
 * Ollama is missing, stopped or without the model. A failed send (the flow
 * returned its failure reply or threw) re-reads the local AI status: when it
 * is not `ready`, the reply is the plain `chat.localAiNotReady` line instead
 * of the generic error. A re-read that answers `ready`, fails or throws keeps
 * the generic error. This also covers a failure right after `ready`, since
 * the main process invalidates the status on a connection-class failure.
 */
import type { TFunction } from 'i18next';
import { aiClient } from '../../../ipc/clients';
import { logger } from '../../../utils/logger';
import { assistantMsg, buildErrorMessage } from './chatMessageBuilders';
import type { ChatMessageData } from './chatMessageBuilders';

/** True when local AI is known to be not ready; false when ready or unknown. */
async function isLocalAINotReady(): Promise<boolean> {
  try {
    const result = await aiClient.getLocalAIStatus();
    return !!(result.success && result.data && result.data.state !== 'ready');
  } catch (error) {
    logger.debug('[chat] local AI status re-read threw', {
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

/** The reply for a send whose flow failed; never throws. */
export async function buildFailedSendReply(
  t: TFunction
): Promise<ChatMessageData> {
  if (await isLocalAINotReady()) {
    return assistantMsg(
      `local-ai-not-ready-${Date.now()}`,
      t('chat.localAiNotReady')
    );
  }
  return buildErrorMessage(t);
}

/**
 * Story 91.7 — the final reply to a sent message. A failed reply, or an
 * extraction clarify reply (nothing extracted), re-reads the local AI
 * status. When it is not `ready`, an extraction reply that keeps the text
 * becomes `chat.localAiNotReadyKept` (the text is back in the input), any
 * other failure `chat.localAiNotReady`. Otherwise the reply is unchanged.
 * `keepInput` survives the swap. Never throws.
 */
export async function resolveSendReply(
  reply: ChatMessageData,
  t: TFunction
): Promise<ChatMessageData> {
  const reread = reply.failed === true || reply.keepInput === 'clarify';
  if (!reread) return reply;
  if (!reply.keepInput) return buildFailedSendReply(t);
  if (await isLocalAINotReady()) {
    return {
      ...assistantMsg(
        `local-ai-not-ready-${Date.now()}`,
        t('chat.localAiNotReadyKept')
      ),
      keepInput: reply.keepInput,
    };
  }
  return reply;
}
