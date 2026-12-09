// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.5 — the chat query flow refuses a question that is too long with
 * a plain assistant line (`chat.query.tooLong`): over the 2000-character cap
 * without an IPC call, and on `NL_QUERY_TOO_LONG` from the service.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { TFunction } from 'i18next';

const { query } = vi.hoisted(() => ({ query: vi.fn() }));

vi.mock('../../../../ipc/chatClient', () => ({
  chatClient: { query, extract: vi.fn() },
}));

import { handleQueryFlow } from '../chatFlowHandlers';
import { CHAT_QUERY_MAX_CHARS } from '../../../../../../shared/nlQueryLimits';

const t = ((key: string) => key) as unknown as TFunction;
const SESSION = '3f1c2a7e-1d2b-4c5d-8e9f-0a1b2c3d4e5f';

describe('handleQueryFlow — too long (Story 91.5)', () => {
  beforeEach(() => {
    query.mockReset();
  });

  it('over the chat cap: chat.query.tooLong, no IPC call', async () => {
    const reply = await handleQueryFlow({
      messageText: `who ${'a'.repeat(CHAT_QUERY_MAX_CHARS)}?`,
      sessionId: SESSION,
      t,
    });

    expect(reply.content).toBe('chat.query.tooLong');
    expect(reply.failed).toBeFalsy();
    expect(query).not.toHaveBeenCalled();
  });

  it('NL_QUERY_TOO_LONG from the service: chat.query.tooLong, not the error message', async () => {
    query.mockResolvedValue({
      success: false,
      error_code: 'NL_QUERY_TOO_LONG',
    });

    const reply = await handleQueryFlow({
      messageText: 'who works at Acme?',
      sessionId: SESSION,
      t,
    });

    expect(reply.content).toBe('chat.query.tooLong');
    expect(reply.failed).toBeFalsy();
  });

  it('a question at the cap is sent', async () => {
    query.mockResolvedValue({ success: true, data: { results: [] } });
    const messageText = 'a'.repeat(CHAT_QUERY_MAX_CHARS);

    await handleQueryFlow({ messageText, sessionId: SESSION, t });

    expect(query).toHaveBeenCalledWith({
      message: messageText,
      session_id: SESSION,
    });
  });

  it('NL_QUERY_NO_PROVIDER keeps the not-ready line', async () => {
    query.mockResolvedValue({
      success: false,
      error_code: 'NL_QUERY_NO_PROVIDER',
    });

    const reply = await handleQueryFlow({
      messageText: 'who works at Acme?',
      sessionId: SESSION,
      t,
    });

    expect(reply.content).toBe('chat.query.noProvider');
  });
});
