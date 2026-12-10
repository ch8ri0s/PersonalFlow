// SPDX-License-Identifier: EUPL-1.2
/**
 * @vitest-environment happy-dom
 *
 * Story 91.4 — the chat body reads the local AI status: it shows the notice
 * above the input, keeps the draft across a status change, opens Settings →
 * AI Providers from the link, and replies "not ready" (not the generic
 * error) when a send fails while local AI is not ready.
 */
import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  render,
  screen,
  fireEvent,
  act,
  waitFor,
} from '@testing-library/react';
import '@testing-library/jest-dom';
import type { LocalAIStatus } from '../../../../../src/renderer/src/ipc/events/aiEvents';
import { CHAT_QUERY_MAX_CHARS } from '../../../../../src/shared/nlQueryLimits';

const { getLocalAIStatus, listeners, chatClientMock } = vi.hoisted(() => ({
  getLocalAIStatus: vi.fn(),
  listeners: [] as Array<(s: unknown) => void>,
  chatClientMock: {
    extract: vi.fn(),
    enrich: vi.fn(),
    query: vi.fn(),
    confirmSuggestion: vi.fn(),
    confirmEnrichment: vi.fn(),
    confirmBatch: vi.fn(),
    session: {
      latest: vi.fn(),
      loadHistory: vi.fn(),
      saveMessage: vi.fn(),
    },
  },
}));

vi.mock('../../../../../src/renderer/src/ipc/clients', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  aiClient: { getLocalAIStatus },
  localAIStatusEvents: {
    on: (_event: string, cb: (s: unknown) => void) => {
      listeners.push(cb);
      return () => undefined;
    },
  },
}));

vi.mock('../../../../../src/renderer/src/ipc/chatClient', () => ({
  chatClient: chatClientMock,
}));

import AIContextualChat from '../../../../../src/renderer/src/components/AIAssistant/components/AIContextualChat';
import { __resetWindowChatSessionForTests } from '../../../../../src/renderer/src/components/AIAssistant/hooks/useChatMessages';
import { useUIStore } from '../../../../../src/renderer/src/stores/uiStore';
import { isLocalAIGuideRouterState } from '../../../../../src/renderer/src/pages/settings/settingsNavigation';

function makeStatus(overrides: Partial<LocalAIStatus> = {}): LocalAIStatus {
  return {
    state: 'ready',
    model: 'qwen3.5:4b-q4_K_M',
    foundModel: null,
    ollamaVersion: '0.12.0',
    minVersion: '0.11.0',
    totalMemoryGb: 16,
    memoryFloorGb: 8,
    baseUrl: 'http://127.0.0.1:11434',
    hostOverrideIgnored: null,
    checkedAt: '2026-12-09T10:00:00.000Z',
    ...overrides,
  };
}

const EXTRACTION_TEXT =
  'Met Jane Smith at the Geneva conference, she is CTO at Acme and her email is jane@acme.com';
const NOT_READY =
  'I could not process that message because local AI is not ready yet; the notice above the message box says what is missing.';
/** Story 91.7: the not-ready line for an extraction send (text kept). */
const KEPT =
  'I could not process that message because local AI is not ready yet. Your text is back in the message box; the notice above it says what is missing.';
const GENERIC_ERROR =
  'Something went wrong during extraction. Please try again.';

async function renderChat() {
  await act(async () => {
    render(<AIContextualChat currentPage="contacts" />);
  });
  // Welcome message appears once the session restore settles.
  await waitFor(() => expect(chatClientMock.session.latest).toHaveBeenCalled());
}

function input(): HTMLInputElement {
  return screen.getByPlaceholderText(
    'Ask me anything about your CRM data...'
  ) as HTMLInputElement;
}

async function send(text: string) {
  fireEvent.change(input(), { target: { value: text } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Send message' }));
  });
}

describe('AIContextualChat — local AI status (Story 91.4)', () => {
  const originalNavigateClassic = useUIStore.getState().navigateClassic;

  afterEach(() => {
    useUIStore.setState({ navigateClassic: originalNavigateClassic });
  });

  beforeEach(() => {
    vi.clearAllMocks();
    listeners.length = 0;
    __resetWindowChatSessionForTests();
    Element.prototype.scrollIntoView = vi.fn();
    chatClientMock.session.latest.mockResolvedValue({
      success: true,
      data: null,
    });
    chatClientMock.session.loadHistory.mockResolvedValue({
      success: true,
      data: [],
    });
    chatClientMock.session.saveMessage.mockResolvedValue({ success: true });
  });

  it('names the model on ready', async () => {
    getLocalAIStatus.mockResolvedValue({ success: true, data: makeStatus() });
    await renderChat();
    expect(
      await screen.findByText('Local AI is ready, using qwen3.5:4b-q4_K_M.')
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Set up local AI' })
    ).toBeNull();
  });

  it('shows nothing when the status read fails, and the chat stays usable', async () => {
    getLocalAIStatus.mockResolvedValue({ success: false, error: 'boom' });
    await renderChat();
    expect(screen.getByTestId('local-ai-status-notice')).toHaveClass('sr-only');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(input()).not.toBeDisabled();
  });

  it('switches the notice on a change event and keeps the typed draft', async () => {
    getLocalAIStatus.mockResolvedValue({ success: true, data: makeStatus() });
    await renderChat();
    await screen.findByText('Local AI is ready, using qwen3.5:4b-q4_K_M.');

    fireEvent.change(input(), { target: { value: 'half-typed draft' } });
    act(() => listeners[0](makeStatus({ state: 'not_running' })));

    expect(screen.getByRole('status')).toHaveTextContent(
      'Local AI is not running'
    );
    expect(
      screen.getByRole('button', { name: 'Set up local AI' })
    ).toBeInTheDocument();
    expect(input().value).toBe('half-typed draft');
    expect(input()).not.toBeDisabled();
  });

  it('the link opens Settings on the local AI guide (Story 91.9)', async () => {
    const navigateClassic = vi.fn();
    useUIStore.setState({ navigateClassic });
    getLocalAIStatus.mockResolvedValue({
      success: true,
      data: makeStatus({ state: 'model_missing' }),
    });
    await renderChat();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Set up local AI' })
    );
    expect(navigateClassic).toHaveBeenCalledTimes(1);
    const [path, state] = navigateClassic.mock.calls[0];
    expect(path).toBe('/settings');
    expect(isLocalAIGuideRouterState(state)).toBe(true);
  });

  it('a failed send while not_running replies with the not-ready line, not the error', async () => {
    getLocalAIStatus.mockResolvedValue({
      success: true,
      data: makeStatus({ state: 'not_running' }),
    });
    chatClientMock.extract.mockResolvedValue({
      success: false,
      error: 'ollama_unreachable',
    });
    await renderChat();
    await send(EXTRACTION_TEXT);

    // Story 91.7: an extraction send keeps the text, so the line is the kept one.
    expect(await screen.findByText(KEPT)).toBeInTheDocument();
    expect(screen.queryByText(NOT_READY)).toBeNull();
    expect(screen.queryByText(GENERIC_ERROR)).toBeNull();
    // The send re-read the status (once on mount, once after the failure).
    expect(getLocalAIStatus).toHaveBeenCalledTimes(2);
    const saved = chatClientMock.session.saveMessage.mock.calls.map(
      (c) => c[0].message.content as string
    );
    expect(saved.some((c) => c === KEPT)).toBe(true);
  });

  it('a throwing send while not_running also replies with the not-ready line', async () => {
    getLocalAIStatus.mockResolvedValue({
      success: true,
      data: makeStatus({ state: 'not_running' }),
    });
    chatClientMock.extract.mockRejectedValue(new Error('ipc failed'));
    await renderChat();
    await send(EXTRACTION_TEXT);
    expect(await screen.findByText(KEPT)).toBeInTheDocument();
    expect(screen.queryByText(NOT_READY)).toBeNull();
  });

  it('a failed send keeps the generic error when the re-read says ready', async () => {
    getLocalAIStatus.mockResolvedValue({ success: true, data: makeStatus() });
    chatClientMock.extract.mockResolvedValue({ success: false });
    await renderChat();
    await send(EXTRACTION_TEXT);
    expect(await screen.findByText(GENERIC_ERROR)).toBeInTheDocument();
  });

  it('a failed send keeps the generic error when the re-read fails', async () => {
    getLocalAIStatus
      .mockResolvedValueOnce({ success: true, data: makeStatus() })
      .mockRejectedValueOnce(new Error('ipc down'));
    chatClientMock.extract.mockResolvedValue({ success: false });
    await renderChat();
    await send(EXTRACTION_TEXT);
    expect(await screen.findByText(GENERIC_ERROR)).toBeInTheDocument();
  });

  it('a question without AI replies with the plain no-provider line', async () => {
    getLocalAIStatus.mockResolvedValue({
      success: true,
      data: makeStatus({ state: 'not_running' }),
    });
    chatClientMock.query.mockResolvedValue({
      success: false,
      error_code: 'NL_QUERY_NO_PROVIDER',
    });
    await renderChat();
    await send('Who works at Acme?');
    expect(
      await screen.findByText(
        'Answering questions needs local AI, which is not ready yet.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByText(/Settings > AI Providers/)).toBeNull();
    expect(screen.queryByText(GENERIC_ERROR)).toBeNull();
  });
});

describe('AIContextualChat — extraction never loses what I typed (Story 91.7)', () => {
  const TOO_LONG = 'That message is too long to process at once.';
  const CLARIFY =
    'I could not extract enough information. Please include a name, email, or company.';

  beforeEach(() => {
    vi.clearAllMocks();
    listeners.length = 0;
    __resetWindowChatSessionForTests();
    Element.prototype.scrollIntoView = vi.fn();
    chatClientMock.session.latest.mockResolvedValue({
      success: true,
      data: null,
    });
    chatClientMock.session.loadHistory.mockResolvedValue({
      success: true,
      data: [],
    });
    chatClientMock.session.saveMessage.mockResolvedValue({ success: true });
  });

  const clarifyReply = {
    success: true,
    data: { action: 'clarify', fields: {} },
  };

  it('nothing extracted while not_running: kept-text line, text back in the empty input, still in the transcript', async () => {
    getLocalAIStatus.mockResolvedValue({
      success: true,
      data: makeStatus({ state: 'not_running' }),
    });
    chatClientMock.extract.mockResolvedValue(clarifyReply);
    await renderChat();
    await send(EXTRACTION_TEXT);

    expect(await screen.findByText(KEPT)).toBeInTheDocument();
    expect(screen.queryByText(CLARIFY)).toBeNull();
    await waitFor(() => expect(input().value).toBe(EXTRACTION_TEXT));
    // The sent message stays in the transcript, and the notice stays visible.
    expect(screen.getByText(EXTRACTION_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Local AI is not running'
    );
    const saved = chatClientMock.session.saveMessage.mock.calls.map(
      (c) => c[0].message
    );
    expect(saved.some((m) => 'keepInput' in m)).toBe(false);
  });

  it.each([
    [
      'resolves { success: false }',
      () => chatClientMock.extract.mockResolvedValue({ success: false }),
    ],
    [
      'rejects',
      () => chatClientMock.extract.mockRejectedValue(new Error('ipc failed')),
    ],
  ])(
    'extraction failure while not_running (extract %s): kept-text line, text back in the empty input',
    async (_label, arrange) => {
      getLocalAIStatus.mockResolvedValue({
        success: true,
        data: makeStatus({ state: 'not_running' }),
      });
      arrange();
      await renderChat();
      await send(EXTRACTION_TEXT);
      expect(await screen.findByText(KEPT)).toBeInTheDocument();
      expect(screen.queryByText(GENERIC_ERROR)).toBeNull();
      await waitFor(() => expect(input().value).toBe(EXTRACTION_TEXT));
    }
  );

  it('cap boundary: exactly CHAT_QUERY_MAX_CHARS reaches extract; one more is refused with no IPC call', async () => {
    getLocalAIStatus.mockResolvedValue({ success: true, data: makeStatus() });
    chatClientMock.extract.mockResolvedValue(clarifyReply);
    await renderChat();
    const atCap = `Met Jane Smith. ${'x'.repeat(CHAT_QUERY_MAX_CHARS - 16)}`;
    expect(atCap).toHaveLength(CHAT_QUERY_MAX_CHARS);
    await send(atCap);
    await waitFor(() =>
      expect(chatClientMock.extract).toHaveBeenCalledWith({ message: atCap })
    );
    await screen.findByText(CLARIFY);

    chatClientMock.extract.mockClear();
    fireEvent.change(input(), { target: { value: '' } });
    const overCap = `${atCap}x`;
    await send(overCap);
    expect(await screen.findByText(new RegExp(TOO_LONG))).toBeInTheDocument();
    expect(chatClientMock.extract).not.toHaveBeenCalled();
    await waitFor(() => expect(input().value).toBe(overCap));
  });

  it('an extraction send rerouted to query that fails still puts the text back', async () => {
    getLocalAIStatus.mockResolvedValue({ success: true, data: makeStatus() });
    chatClientMock.extract.mockResolvedValue({
      success: false,
      redirect_to: 'query',
    });
    chatClientMock.query.mockResolvedValue({ success: false });
    await renderChat();
    await send(EXTRACTION_TEXT);
    expect(await screen.findByText(GENERIC_ERROR)).toBeInTheDocument();
    expect(chatClientMock.query).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(input().value).toBe(EXTRACTION_TEXT));
  });

  it('a new draft typed while waiting is never overwritten', async () => {
    getLocalAIStatus.mockResolvedValue({
      success: true,
      data: makeStatus({ state: 'not_running' }),
    });
    let resolveExtract: (value: unknown) => void = () => undefined;
    chatClientMock.extract.mockReturnValue(
      new Promise((resolve) => {
        resolveExtract = resolve;
      })
    );
    await renderChat();
    await send(EXTRACTION_TEXT);
    expect(input().value).toBe('');
    fireEvent.change(input(), { target: { value: 'my new draft' } });
    await act(async () => {
      resolveExtract(clarifyReply);
    });

    expect(await screen.findByText(KEPT)).toBeInTheDocument();
    expect(input().value).toBe('my new draft');
  });

  it('over the 2000-char cap: too-long line, text kept, no IPC call', async () => {
    getLocalAIStatus.mockResolvedValue({ success: true, data: makeStatus() });
    await renderChat();
    const long = 'x'.repeat(CHAT_QUERY_MAX_CHARS + 1);
    await send(long);

    expect(await screen.findByText(new RegExp(TOO_LONG))).toBeInTheDocument();
    expect(chatClientMock.extract).not.toHaveBeenCalled();
    await waitFor(() => expect(input().value).toBe(long));
  });

  it('extraction failure while ready: generic error, text back in the input', async () => {
    getLocalAIStatus.mockResolvedValue({ success: true, data: makeStatus() });
    chatClientMock.extract.mockResolvedValue({ success: false });
    await renderChat();
    await send(EXTRACTION_TEXT);
    expect(await screen.findByText(GENERIC_ERROR)).toBeInTheDocument();
    await waitFor(() => expect(input().value).toBe(EXTRACTION_TEXT));
  });

  it('a throwing extract IPC while ready: generic error, text back in the input', async () => {
    getLocalAIStatus.mockResolvedValue({ success: true, data: makeStatus() });
    chatClientMock.extract.mockRejectedValue(new Error('ipc failed'));
    await renderChat();
    await send(EXTRACTION_TEXT);
    expect(await screen.findByText(GENERIC_ERROR)).toBeInTheDocument();
    await waitFor(() => expect(input().value).toBe(EXTRACTION_TEXT));
  });

  it('clarify while ready: the clarify reply, text back in the input', async () => {
    getLocalAIStatus.mockResolvedValue({ success: true, data: makeStatus() });
    chatClientMock.extract.mockResolvedValue(clarifyReply);
    await renderChat();
    await send(EXTRACTION_TEXT);
    expect(await screen.findByText(CLARIFY)).toBeInTheDocument();
    await waitFor(() => expect(input().value).toBe(EXTRACTION_TEXT));
  });

  it('a failed question (not extraction) while not_running: plain not-ready line, input stays empty', async () => {
    getLocalAIStatus.mockResolvedValue({
      success: true,
      data: makeStatus({ state: 'not_running' }),
    });
    chatClientMock.query.mockResolvedValue({ success: false });
    await renderChat();
    await send('Who works at Acme?');
    expect(await screen.findByText(NOT_READY)).toBeInTheDocument();
    expect(screen.queryByText(KEPT)).toBeNull();
    expect(input().value).toBe('');
  });

  it('a preview card is a result: the input stays empty', async () => {
    getLocalAIStatus.mockResolvedValue({ success: true, data: makeStatus() });
    chatClientMock.extract.mockResolvedValue({
      success: true,
      data: {
        action: 'create',
        fields: { first_name: 'Jane', last_name: 'Smith' },
        suggestion_id: 's-1',
      },
    });
    await renderChat();
    await send(EXTRACTION_TEXT);
    await waitFor(() =>
      expect(chatClientMock.session.saveMessage).toHaveBeenCalledTimes(2)
    );
    expect(input().value).toBe('');
    // Ready + result: no status re-read beyond the mount read.
    expect(getLocalAIStatus).toHaveBeenCalledTimes(1);
  });
});
