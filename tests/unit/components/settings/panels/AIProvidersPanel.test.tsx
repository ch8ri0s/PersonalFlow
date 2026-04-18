import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AIProvidersPanel from '../../../../../src/renderer/src/components/settings/panels/AIProvidersPanel';

// ── Mocks ──

const mockHasApiKey = vi.fn();
const mockGetMaskedApiKey = vi.fn();
const mockSaveApiKey = vi.fn();
const mockDeleteApiKey = vi.fn();
const mockTestConnection = vi.fn();
const mockGetOllamaStatus = vi.fn();
const mockGetLocalModelInfoV2 = vi.fn();
const mockDeleteLocalModel = vi.fn();
const mockRedownloadLocalModel = vi.fn();
const mockResetUsage = vi.fn();
const mockSettingsGetAll = vi.fn();
const mockSettingsUpdate = vi.fn();

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  aiClient: {
    hasApiKey: (...args: any[]) => mockHasApiKey(...args),
    getMaskedApiKey: (...args: any[]) => mockGetMaskedApiKey(...args),
    saveApiKey: (...args: any[]) => mockSaveApiKey(...args),
    deleteApiKey: (...args: any[]) => mockDeleteApiKey(...args),
    testConnection: (...args: any[]) => mockTestConnection(...args),
    getOllamaStatus: (...args: any[]) => mockGetOllamaStatus(...args),
    getLocalModelInfoV2: (...args: any[]) => mockGetLocalModelInfoV2(...args),
    deleteLocalModel: (...args: any[]) => mockDeleteLocalModel(...args),
    redownloadLocalModel: (...args: any[]) => mockRedownloadLocalModel(...args),
    resetUsage: (...args: any[]) => mockResetUsage(...args),
  },
  settingsClient: {
    'get-all': (...args: any[]) => mockSettingsGetAll(...args),
    update: (...args: any[]) => mockSettingsUpdate(...args),
  },
}));

const mockShowMessage = vi.fn();

function setupDefaultMocks() {
  mockHasApiKey.mockResolvedValue({
    success: true,
    data: { anthropic: false, openai: false, mistral: false },
  });
  mockGetMaskedApiKey.mockResolvedValue({
    success: true,
    data: { maskedKey: null },
  });
  mockGetOllamaStatus.mockResolvedValue({
    success: true,
    data: { installed: false, running: false },
  });
  mockGetLocalModelInfoV2.mockResolvedValue({
    success: true,
    data: {
      installed: true,
      sizeBytes: 500_000_000,
      cachePath: '/tmp/cache',
      modelId: 'onnx-community/gemma-3-1b-it-ONNX',
    },
  });
  mockSettingsGetAll.mockResolvedValue({
    success: true,
    data: {
      'ai.cloudConsented': false,
      'ai.usage.anthropic.promptTokens': '0',
      'ai.usage.anthropic.completionTokens': '0',
      'ai.usage.openai.promptTokens': '0',
      'ai.usage.openai.completionTokens': '0',
      'ai.usage.mistral.promptTokens': '0',
      'ai.usage.mistral.completionTokens': '0',
      'ai.usage.resetDate': null,
    },
  });
  mockSettingsUpdate.mockResolvedValue({ success: true });
  mockSaveApiKey.mockResolvedValue({ success: true });
  mockDeleteApiKey.mockResolvedValue({ success: true });
  mockTestConnection.mockResolvedValue({
    success: true,
    data: { connected: true, model_name: 'claude-sonnet-4-20250514' },
  });
  mockDeleteLocalModel.mockResolvedValue({
    success: true,
    data: { sizeBytesFreed: 500_000_000, fallbackProvider: 'Ollama' },
  });
  mockRedownloadLocalModel.mockResolvedValue({
    success: true,
    data: { message: 'ok' },
  });
  mockResetUsage.mockResolvedValue({ success: true });
}

describe('AIProvidersPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupDefaultMocks();
  });

  // ── Tier Status ──

  it('renders 3-tier status overview', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-tier-status')
      ).toBeInTheDocument();
    });
    expect(
      screen.getByTestId('ai-providers-panel-tier-slm')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('ai-providers-panel-tier-ollama')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('ai-providers-panel-tier-cloud')
    ).toBeInTheDocument();
  });

  it('shows SLM as installed when local model exists', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-tier-slm')
      ).toBeInTheDocument();
    });
    // i18n mock returns 'Always on' from the setup keys
    expect(screen.getByText('Always on')).toBeInTheDocument();
  });

  it('shows Ollama as not detected when not running', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(screen.getByText('Not detected')).toBeInTheDocument();
    });
  });

  it('shows cloud as not configured when no keys set', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(screen.getByText('Not configured')).toBeInTheDocument();
    });
  });

  // ── API Key Fields ──

  it('renders API key input fields for all 3 providers', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-anthropic-key-input')
      ).toBeInTheDocument();
    });
    expect(
      screen.getByTestId('ai-providers-openai-key-input')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('ai-providers-mistral-key-input')
    ).toBeInTheDocument();
  });

  it('shows key as configured when provider has key', async () => {
    mockHasApiKey.mockResolvedValue({
      success: true,
      data: { anthropic: true, openai: false, mistral: false },
    });
    mockGetMaskedApiKey.mockResolvedValue({
      success: true,
      data: { maskedKey: 'sk-a...xxxx' },
    });

    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-anthropic-status')
      ).toHaveTextContent('API key configured');
    });
  });

  // ── Show/Hide Toggle ──

  it('toggles API key visibility', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-anthropic-toggle-key')
      ).toBeInTheDocument();
    });

    const input = screen.getByTestId(
      'ai-providers-anthropic-key-input'
    ) as HTMLInputElement;
    expect(input.type).toBe('password');

    fireEvent.click(screen.getByTestId('ai-providers-anthropic-toggle-key'));
    expect(input.type).toBe('text');
  });

  // ── Connection Test ──

  it('tests connection and shows success', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-anthropic-key-input')
      ).toBeInTheDocument();
    });

    const input = screen.getByTestId('ai-providers-anthropic-key-input');
    fireEvent.change(input, { target: { value: 'sk-test-key-123' } });

    fireEvent.click(screen.getByTestId('ai-providers-anthropic-test-btn'));

    await waitFor(() => {
      expect(mockTestConnection).toHaveBeenCalledWith({
        provider: 'anthropic',
        apiKey: 'sk-test-key-123',
      });
    });

    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-anthropic-test-result')
      ).toBeInTheDocument();
    });
  });

  it('shows error on failed connection test', async () => {
    mockTestConnection.mockResolvedValue({
      success: true,
      data: { connected: false, error: 'Invalid API key' },
    });

    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-anthropic-key-input')
      ).toBeInTheDocument();
    });

    fireEvent.change(screen.getByTestId('ai-providers-anthropic-key-input'), {
      target: { value: 'bad-key' },
    });
    fireEvent.click(screen.getByTestId('ai-providers-anthropic-test-btn'));

    await waitFor(() => {
      expect(screen.getByText('Invalid API key')).toBeInTheDocument();
    });
  });

  // ── Consent Toggle ──

  it('renders consent toggle', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-consent-toggle')
      ).toBeInTheDocument();
    });
  });

  it('shows consent dialog when enabling cloud AI', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-consent-toggle')
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('ai-providers-panel-consent-toggle'));

    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-consent-confirm')
      ).toBeInTheDocument();
    });
  });

  it('saves consent on confirm', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-consent-toggle')
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('ai-providers-panel-consent-toggle'));

    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-consent-confirm')
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('ai-providers-panel-consent-confirm'));

    await waitFor(() => {
      expect(mockSettingsUpdate).toHaveBeenCalledWith({
        'ai.cloudConsented': true,
      });
    });
  });

  // ── Token Usage ──

  it('renders usage section with no usage message', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-usage')
      ).toBeInTheDocument();
    });
    expect(screen.getByText('No usage recorded')).toBeInTheDocument();
  });

  it('shows usage counters when data exists', async () => {
    mockSettingsGetAll.mockResolvedValue({
      success: true,
      data: {
        'ai.cloudConsented': false,
        'ai.usage.anthropic.promptTokens': '1500',
        'ai.usage.anthropic.completionTokens': '500',
        'ai.usage.openai.promptTokens': '0',
        'ai.usage.openai.completionTokens': '0',
        'ai.usage.mistral.promptTokens': '0',
        'ai.usage.mistral.completionTokens': '0',
        'ai.usage.resetDate': null,
      },
    });

    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-usage-anthropic')
      ).toBeInTheDocument();
    });
  });

  it('resets usage counters', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-usage-reset')
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('ai-providers-panel-usage-reset'));

    await waitFor(() => {
      expect(mockResetUsage).toHaveBeenCalled();
    });
  });

  // ── Local Model ──

  it('shows local model as installed', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-local-model')
      ).toBeInTheDocument();
    });
    expect(screen.getByText('Installed')).toBeInTheDocument();
  });

  it('shows re-download button when model not installed', async () => {
    mockGetLocalModelInfoV2.mockResolvedValue({
      success: true,
      data: {
        installed: false,
        sizeBytes: 0,
        cachePath: '/tmp',
        modelId: 'onnx-community/gemma-3-1b-it-ONNX',
      },
    });

    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-redownload-btn')
      ).toBeInTheDocument();
    });
  });

  it('disables delete button when no fallback available', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-delete-model-btn')
      ).toBeInTheDocument();
    });

    expect(
      screen.getByTestId('ai-providers-panel-delete-model-btn')
    ).toBeDisabled();
  });

  // ── Ollama ──

  it('shows Ollama refresh button', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-ollama-refresh')
      ).toBeInTheDocument();
    });
  });

  it('refreshes Ollama status on button click', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-ollama-refresh')
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId('ai-providers-panel-ollama-refresh'));

    await waitFor(() => {
      // Called once on mount, once on click
      expect(mockGetOllamaStatus).toHaveBeenCalledTimes(2);
    });
  });
});
