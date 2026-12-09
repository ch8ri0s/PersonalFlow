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
import { isAiProvidersRouterState } from '../../../../../src/renderer/src/pages/settings/settingsNavigation';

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
  'I could not process that message because local AI is not ready yet';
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

  it('the link opens Settings with the AI Providers router state', async () => {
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
    expect(isAiProvidersRouterState(state)).toBe(true);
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

    expect(await screen.findByText(new RegExp(NOT_READY))).toBeInTheDocument();
    expect(screen.queryByText(GENERIC_ERROR)).toBeNull();
    // The send re-read the status (once on mount, once after the failure).
    expect(getLocalAIStatus).toHaveBeenCalledTimes(2);
    const saved = chatClientMock.session.saveMessage.mock.calls.map(
      (c) => c[0].message.content as string
    );
    expect(saved.some((c) => c.includes(NOT_READY))).toBe(true);
  });

  it('a throwing send while not_running also replies with the not-ready line', async () => {
    getLocalAIStatus.mockResolvedValue({
      success: true,
      data: makeStatus({ state: 'not_running' }),
    });
    chatClientMock.extract.mockRejectedValue(new Error('ipc failed'));
    await renderChat();
    await send(EXTRACTION_TEXT);
    expect(await screen.findByText(new RegExp(NOT_READY))).toBeInTheDocument();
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
