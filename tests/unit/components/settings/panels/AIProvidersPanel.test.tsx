import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import {
  act,
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from '@testing-library/react';
import AIProvidersPanel from '../../../../../src/renderer/src/components/settings/panels/AIProvidersPanel';
import type {
  LocalAIState,
  LocalAIStatus,
} from '../../../../../src/renderer/src/ipc/events/aiEvents';

// Story 91.10: Settings → Local AI — the AD-29 status in one sentence, the
// model in use, the model picker and the "Set up local AI" guide link.

const DEFAULT = 'qwen3.5:4b-q4_K_M';
const ALT = 'qwen3.5:9b-q4_K_M';

const mockGetLocalAIStatus = vi.fn();
const mockGetLocalModelChoices = vi.fn();
const mockSetLocalModel = vi.fn();
const mockGetLocalModelInfoV2 = vi.fn();
const mockRedownloadLocalModel = vi.fn();
const mockHasApiKey = vi.fn();
const mockSettingsUpdate = vi.fn();
const statusListeners = new Set<(s: LocalAIStatus) => void>();

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  aiClient: {
    getLocalAIStatus: (...args: any[]) => mockGetLocalAIStatus(...args),
    getLocalModelChoices: (...args: any[]) => mockGetLocalModelChoices(...args),
    setLocalModel: (...args: any[]) => mockSetLocalModel(...args),
    getLocalModelInfoV2: (...args: any[]) => mockGetLocalModelInfoV2(...args),
    redownloadLocalModel: (...args: any[]) => mockRedownloadLocalModel(...args),
    hasApiKey: (...args: any[]) => mockHasApiKey(...args),
  },
  localAIStatusEvents: {
    on: (_event: string, listener: (s: LocalAIStatus) => void) => {
      statusListeners.add(listener);
      return () => statusListeners.delete(listener);
    },
  },
  settingsClient: {
    update: (...args: any[]) => mockSettingsUpdate(...args),
  },
}));

const PANEL = 'ai-providers-panel';

function makeStatus(
  state: LocalAIState,
  overrides: Partial<LocalAIStatus> = {}
): LocalAIStatus {
  return {
    state,
    model: DEFAULT,
    foundModel: null,
    ollamaVersion: state === 'ready' ? '0.40.0' : null,
    minVersion: '0.40.0',
    totalMemoryGb: 16,
    memoryFloorGb: 8,
    baseUrl: 'http://127.0.0.1:11434',
    hostOverrideIgnored: null,
    checkedAt: '2026-12-10T10:00:00.000Z',
    ...overrides,
  };
}

function ok<T>(data: T) {
  return { success: true, data };
}

const CHOICES_16GB = {
  current: DEFAULT,
  choices: [
    { model: DEFAULT, kind: 'default' },
    { model: ALT, kind: 'alternative' },
    { model: 'llama3.2:3b', kind: 'installed' },
  ],
};

function emitStatus(status: LocalAIStatus) {
  act(() => {
    for (const listener of statusListeners) listener(status);
  });
}

async function renderReady() {
  render(<AIProvidersPanel />);
  await waitFor(() =>
    expect(
      screen.getByRole('radio', { name: `${DEFAULT} (default)` })
    ).toBeChecked()
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  statusListeners.clear();
  mockGetLocalAIStatus.mockResolvedValue(ok(makeStatus('ready')));
  mockGetLocalModelChoices.mockResolvedValue(ok(CHOICES_16GB));
});

describe('AIProvidersPanel — Settings → Local AI (Story 91.10)', () => {
  it('shows the status sentence, the model in use, the picker and the setup link', async () => {
    await renderReady();

    expect(screen.getByText('Local AI')).toBeInTheDocument();
    expect(screen.getByTestId(`${PANEL}-status`)).toHaveTextContent(
      `Local AI is ready, using ${DEFAULT}.`
    );
    expect(screen.getByTestId(`${PANEL}-model-in-use`)).toHaveTextContent(
      `Model in use: ${DEFAULT}`
    );
    const group = screen.getByRole('group', { name: 'Model' });
    expect(within(group).getAllByRole('radio')).toHaveLength(3);
    expect(
      within(group).getByRole('radio', {
        name: `${ALT}: better answers, slower`,
      })
    ).not.toBeChecked();
    expect(
      within(group).getByRole('radio', { name: 'llama3.2:3b (installed)' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Set up local AI' })
    ).toBeInTheDocument();
  });

  it('shows the non-ready sentence and still offers setup', async () => {
    mockGetLocalAIStatus.mockResolvedValue(ok(makeStatus('not_running')));
    render(<AIProvidersPanel />);
    await waitFor(() =>
      expect(screen.getByTestId(`${PANEL}-status`)).toHaveTextContent(
        /Local AI is not running/
      )
    );
    expect(
      screen.getByRole('button', { name: 'Set up local AI' })
    ).toBeInTheDocument();
  });

  it('lists no 9b when main does not offer it (8 GB)', async () => {
    mockGetLocalModelChoices.mockResolvedValue(
      ok({ current: DEFAULT, choices: [{ model: DEFAULT, kind: 'default' }] })
    );
    await renderReady();
    expect(screen.getAllByRole('radio')).toHaveLength(1);
    expect(screen.queryByText(new RegExp(ALT))).toBeNull();
  });

  it('D2: a current model not among the choices is still listed and checked', async () => {
    mockGetLocalAIStatus.mockResolvedValue(
      ok(makeStatus('model_missing', { model: 'removed:13b' }))
    );
    mockGetLocalModelChoices.mockResolvedValue(
      ok({ ...CHOICES_16GB, current: 'removed:13b' })
    );
    render(<AIProvidersPanel />);
    await waitFor(() =>
      expect(
        screen.getByRole('radio', { name: 'removed:13b (in use)' })
      ).toBeChecked()
    );
  });

  it('a pick saves at once, disables the radios while pending and applies the returned status', async () => {
    await renderReady();
    let resolveSave!: (value: unknown) => void;
    mockSetLocalModel.mockReturnValue(
      new Promise((resolve) => {
        resolveSave = resolve;
      })
    );

    const alt = screen.getByRole('radio', {
      name: `${ALT}: better answers, slower`,
    });
    fireEvent.click(alt);

    expect(mockSetLocalModel).toHaveBeenCalledWith({ model: ALT });
    expect(alt).toBeChecked();
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toHaveAttribute('aria-disabled', 'true');
    }
    // A second pick while pending is ignored.
    fireEvent.click(
      screen.getByRole('radio', { name: 'llama3.2:3b (installed)' })
    );
    expect(mockSetLocalModel).toHaveBeenCalledTimes(1);

    mockGetLocalModelChoices.mockResolvedValue(
      ok({ ...CHOICES_16GB, current: ALT })
    );
    await act(async () => {
      resolveSave(ok(makeStatus('model_missing', { model: ALT })));
    });

    await waitFor(() =>
      expect(screen.getByTestId(`${PANEL}-status`)).toHaveTextContent(
        `Local AI needs the model ${ALT}, which is not downloaded yet.`
      )
    );
    expect(alt).toBeChecked();
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toHaveAttribute('aria-disabled', 'false');
    }
  });

  it('picking the current model sends nothing', async () => {
    await renderReady();
    fireEvent.click(
      screen.getByRole('radio', { name: `${DEFAULT} (default)` })
    );
    expect(mockSetLocalModel).not.toHaveBeenCalled();
  });

  it('an IPC failure reverts the selection to the model in use and re-enables the radios', async () => {
    await renderReady();
    mockSetLocalModel.mockRejectedValue(new Error('ipc down'));

    await act(async () => {
      fireEvent.click(
        screen.getByRole('radio', { name: `${ALT}: better answers, slower` })
      );
    });

    await waitFor(() =>
      expect(
        screen.getByRole('radio', { name: `${DEFAULT} (default)` })
      ).toBeChecked()
    );
    for (const radio of screen.getAllByRole('radio')) {
      expect(radio).toHaveAttribute('aria-disabled', 'false');
    }
  });

  it('a refused save reverts the selection; a failed choices read keeps the last choices', async () => {
    await renderReady();
    mockSetLocalModel.mockResolvedValue({ success: false, error: 'locked' });
    mockGetLocalModelChoices.mockResolvedValue({
      success: false,
      error: 'down',
    });

    await act(async () => {
      fireEvent.click(
        screen.getByRole('radio', { name: `${ALT}: better answers, slower` })
      );
    });

    await waitFor(() =>
      expect(
        screen.getByRole('radio', { name: `${DEFAULT} (default)` })
      ).toBeChecked()
    );
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(screen.getByTestId(`${PANEL}-status`)).toHaveTextContent(
      `Local AI is ready, using ${DEFAULT}.`
    );
  });

  it('re-reads the choices on a status change of state, model or version, not otherwise', async () => {
    await renderReady();
    expect(mockGetLocalModelChoices).toHaveBeenCalledTimes(1);

    emitStatus(makeStatus('ready', { checkedAt: '2026-12-10T11:00:00.000Z' }));
    expect(mockGetLocalModelChoices).toHaveBeenCalledTimes(1);

    // Model only.
    emitStatus(makeStatus('ready', { model: 'llama3.2:3b' }));
    await waitFor(() =>
      expect(mockGetLocalModelChoices).toHaveBeenCalledTimes(2)
    );

    // Ollama version only.
    emitStatus(
      makeStatus('ready', { model: 'llama3.2:3b', ollamaVersion: '0.41.0' })
    );
    await waitFor(() =>
      expect(mockGetLocalModelChoices).toHaveBeenCalledTimes(3)
    );

    // State only.
    emitStatus(
      makeStatus('not_running', {
        model: 'llama3.2:3b',
        ollamaVersion: '0.41.0',
      })
    );
    await waitFor(() =>
      expect(mockGetLocalModelChoices).toHaveBeenCalledTimes(4)
    );
  });

  it('after a successful pick the saved model stays checked while the re-read is pending, with one re-read', async () => {
    await renderReady();
    mockSetLocalModel.mockResolvedValue(
      ok(makeStatus('model_missing', { model: ALT }))
    );
    let resolveRead!: (value: unknown) => void;
    mockGetLocalModelChoices.mockReturnValue(
      new Promise((resolve) => {
        resolveRead = resolve;
      })
    );

    const alt = screen.getByRole('radio', {
      name: `${ALT}: better answers, slower`,
    });
    await act(async () => {
      fireEvent.click(alt);
    });

    expect(alt).toBeChecked();
    // The status change from the save starts no second read.
    expect(mockGetLocalModelChoices).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveRead({ success: false, error: 'down' });
    });
    await waitFor(() =>
      expect(screen.getAllByRole('radio')[0]).toHaveAttribute(
        'aria-disabled',
        'false'
      )
    );
    expect(alt).toBeChecked();
    expect(
      screen.getByRole('radio', { name: `${DEFAULT} (default)` })
    ).not.toBeChecked();
  });

  it.each<LocalAIState>(['os_unsupported', 'below_memory_floor'])(
    '%s shows only the statement: no model line, picker or setup link',
    async (state) => {
      mockGetLocalAIStatus.mockResolvedValue(ok(makeStatus(state)));
      render(<AIProvidersPanel />);
      await waitFor(() =>
        expect(screen.getByTestId(`${PANEL}-local-ai`)).toHaveAttribute(
          'data-state',
          state
        )
      );
      expect(screen.getByTestId(`${PANEL}-status`).textContent).not.toBe('');
      expect(screen.queryByTestId(`${PANEL}-model-in-use`)).toBeNull();
      expect(screen.queryByRole('radio')).toBeNull();
      expect(
        screen.queryByRole('button', { name: 'Set up local AI' })
      ).toBeNull();
    }
  );

  it('with no status yet shows only the title', async () => {
    mockGetLocalAIStatus.mockReturnValue(new Promise(() => {}));
    render(<AIProvidersPanel />);
    await waitFor(() => expect(mockGetLocalModelChoices).toHaveBeenCalled());
    expect(screen.getByText('Local AI')).toBeInTheDocument();
    expect(screen.getByTestId(`${PANEL}-status`)).toHaveTextContent('');
    expect(screen.queryByRole('radio')).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Set up local AI' })
    ).toBeNull();
  });

  it('offers no old Ollama, provider, bundled-model or hardware card and never touches them', async () => {
    await renderReady();

    for (const id of [
      'ollama-card',
      'ollama-refresh',
      'ollama-help-link',
      'mode-selector',
      'section-cloud',
      'redownload-btn',
      'cloud-provider-select',
      'usage',
    ]) {
      expect(screen.queryByTestId(`${PANEL}-${id}`)).toBeNull();
    }
    expect(screen.queryByText('Install Ollama')).toBeNull();
    expect(screen.queryByText(/Anthropic|OpenAI|Mistral/)).toBeNull();
    expect(mockRedownloadLocalModel).not.toHaveBeenCalled();
    expect(mockGetLocalModelInfoV2).not.toHaveBeenCalled();
    expect(mockHasApiKey).not.toHaveBeenCalled();
    expect(mockSettingsUpdate).not.toHaveBeenCalled();
  });
});

// Story 91.9: the local AI guide as an in-shell view of the panel.
describe('AIProvidersPanel — local AI guide (Story 91.9)', () => {
  beforeEach(() => {
    mockGetLocalAIStatus.mockResolvedValue(ok(makeStatus('not_running')));
  });

  it('Set up local AI opens the guide with three rows; the title has focus; Back restores the panel, focuses the opener and re-reads the choices; no Continue', async () => {
    render(<AIProvidersPanel />);
    const opener = await screen.findByRole('button', {
      name: 'Set up local AI',
    });

    await act(async () => {
      fireEvent.click(opener);
    });

    expect(screen.getByTestId(PANEL)).not.toBeVisible();
    const title = screen.getByRole('heading', { name: 'Set up local AI' });
    expect(title).toHaveFocus();
    await waitFor(() =>
      expect(document.getElementById('local-ai-row-start')).toHaveAttribute(
        'data-state',
        'needsAttention'
      )
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.queryByRole('button', { name: /continue/i })).toBeNull();
    const readsBefore = mockGetLocalModelChoices.mock.calls.length;

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Back to Settings' }));
    });

    expect(screen.queryByTestId('local-ai-guide')).toBeNull();
    expect(screen.getByTestId(PANEL)).toBeVisible();
    expect(opener).toHaveFocus();
    await waitFor(() =>
      expect(mockGetLocalModelChoices.mock.calls.length).toBeGreaterThan(
        readsBefore
      )
    );
  });

  it('a deep-link request opens the guide; a new request id reopens it after Back', async () => {
    const { rerender } = render(
      <AIProvidersPanel localAIGuideRequest={{ requestId: 1 }} />
    );
    await waitFor(() =>
      expect(screen.getByTestId('local-ai-guide')).toBeInTheDocument()
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Back to Settings' }));
    });
    expect(screen.queryByTestId('local-ai-guide')).toBeNull();

    rerender(<AIProvidersPanel localAIGuideRequest={{ requestId: 1 }} />);
    expect(screen.queryByTestId('local-ai-guide')).toBeNull();

    rerender(<AIProvidersPanel localAIGuideRequest={{ requestId: 2 }} />);
    await waitFor(() =>
      expect(screen.getByTestId('local-ai-guide')).toBeInTheDocument()
    );
  });
});
