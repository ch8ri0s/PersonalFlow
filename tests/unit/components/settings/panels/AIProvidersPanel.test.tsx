import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AIProvidersPanel from '../../../../../src/renderer/src/components/settings/panels/AIProvidersPanel';

// Story 91.3 (AD-29): the panel offers Ollama only. No mode selector, no
// bundled-model download or delete, no cloud provider, consent or usage, and
// nothing is read or written for `ai.mode`.

const mockGetOllamaStatus = vi.fn();
const mockGetLocalModelInfoV2 = vi.fn();
const mockRedownloadLocalModel = vi.fn();
const mockHasApiKey = vi.fn();
const mockSettingsGetAll = vi.fn();
const mockSettingsUpdate = vi.fn();
const mockAiEventsOn = vi.fn().mockReturnValue(() => {});

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  aiClient: {
    getOllamaStatus: (...args: any[]) => mockGetOllamaStatus(...args),
    getLocalModelInfoV2: (...args: any[]) => mockGetLocalModelInfoV2(...args),
    redownloadLocalModel: (...args: any[]) => mockRedownloadLocalModel(...args),
    hasApiKey: (...args: any[]) => mockHasApiKey(...args),
  },
  aiEvents: {
    on: (...args: any[]) => mockAiEventsOn(...args),
    off: vi.fn(),
  },
  settingsClient: {
    getAll: (...args: any[]) => mockSettingsGetAll(...args),
    update: (...args: any[]) => mockSettingsUpdate(...args),
  },
}));

const PANEL = 'ai-providers-panel';

describe('AIProvidersPanel — Ollama only (Story 91.3)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetOllamaStatus.mockResolvedValue({
      success: true,
      data: { installed: false, running: false },
    });
    // A user still on the old `ai.mode=local` with the bundled model deleted:
    // the panel must not offer or trigger a download for them.
    mockSettingsGetAll.mockResolvedValue({
      success: true,
      data: { 'ai.mode': 'local', 'ai.localModelDeleted': 'true' },
    });
    mockGetLocalModelInfoV2.mockResolvedValue({
      success: true,
      data: { installed: false, sizeBytes: 0 },
    });
  });

  it('renders one Ollama card with its status', async () => {
    render(<AIProvidersPanel />);

    expect(screen.getByTestId(`${PANEL}-ollama-card`)).toBeInTheDocument();
    expect(screen.getByText('Ollama')).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByText('Not running')).toBeInTheDocument()
    );
    expect(screen.getByTestId(`${PANEL}-ollama-help-link`)).toBeInTheDocument();
  });

  it('shows Running when Ollama answers', async () => {
    mockGetOllamaStatus.mockResolvedValue({
      success: true,
      data: { installed: true, running: true },
    });
    render(<AIProvidersPanel />);

    await waitFor(() =>
      expect(screen.getByText('Running')).toBeInTheDocument()
    );
    expect(screen.queryByTestId(`${PANEL}-ollama-help-link`)).toBeNull();
  });

  it('rechecks Ollama on refresh', async () => {
    render(<AIProvidersPanel />);
    await waitFor(() => expect(mockGetOllamaStatus).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(screen.getByTestId(`${PANEL}-ollama-refresh`)).not.toBeDisabled()
    );

    fireEvent.click(screen.getByTestId(`${PANEL}-ollama-refresh`));

    await waitFor(() => expect(mockGetOllamaStatus).toHaveBeenCalledTimes(2));
  });

  it('offers no mode choice, bundled model, cloud provider or usage', async () => {
    render(<AIProvidersPanel />);
    await waitFor(() => expect(mockGetOllamaStatus).toHaveBeenCalled());

    for (const id of [
      'mode-selector',
      'mode-option-local',
      'mode-option-cloud',
      'section-local',
      'section-cloud',
      'redownload-btn',
      'download-progress',
      'delete-local-model-btn',
      'cloud-provider-select',
      'usage',
      'migration-banner',
    ]) {
      expect(screen.queryByTestId(`${PANEL}-${id}`)).toBeNull();
    }
    expect(screen.queryByText(/gemma/i)).toBeNull();
    expect(screen.queryByText(/Anthropic|OpenAI|Mistral/)).toBeNull();
  });

  it('never downloads the bundled model, even for ai.mode=local upgraders', async () => {
    render(<AIProvidersPanel />);
    await waitFor(() => expect(mockGetOllamaStatus).toHaveBeenCalled());

    expect(mockRedownloadLocalModel).not.toHaveBeenCalled();
    expect(mockGetLocalModelInfoV2).not.toHaveBeenCalled();
    expect(mockSettingsGetAll).not.toHaveBeenCalled();
    expect(mockSettingsUpdate).not.toHaveBeenCalled();
    expect(mockHasApiKey).not.toHaveBeenCalled();
    expect(mockAiEventsOn).not.toHaveBeenCalled();
  });
});
