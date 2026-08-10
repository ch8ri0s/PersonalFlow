import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import AIProvidersPanel from '../../../../../src/renderer/src/components/settings/panels/AIProvidersPanel';

// ── Mocks ──

// This file covers the panel as it behaves when the cloud tier is ENABLED, so
// the cloud UI keeps its coverage while `CLOUD_AI_PROVIDERS_ENABLED` is false
// in production. The shipped (local-only) rendering is asserted in
// `AIProvidersPanel.cloudDisabled.test.tsx`.
vi.mock('../../../../../src/shared/featureFlags', () => ({
  CLOUD_AI_PROVIDERS_ENABLED: true,
}));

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
  aiEvents: {
    on: vi.fn().mockReturnValue(() => {}),
    off: vi.fn(),
  },
  settingsClient: {
    getAll: (...args: any[]) => mockSettingsGetAll(...args),
    update: (...args: any[]) => mockSettingsUpdate(...args),
  },
}));

const mockShowMessage = vi.fn();

function makeSettingsData(overrides: Record<string, unknown> = {}) {
  return {
    'ai.mode': 'local',
    'ai.cloudProvider': 'anthropic',
    'ai.modeBannerDismissed': false,
    'ai.cloudConsented': false,
    'ai.usage.anthropic.promptTokens': '0',
    'ai.usage.anthropic.completionTokens': '0',
    'ai.usage.openai.promptTokens': '0',
    'ai.usage.openai.completionTokens': '0',
    'ai.usage.mistral.promptTokens': '0',
    'ai.usage.mistral.completionTokens': '0',
    'ai.usage.resetDate': null,
    ...overrides,
  };
}

function setupDefaultMocks(settingsOverrides: Record<string, unknown> = {}) {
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
    data: makeSettingsData(settingsOverrides),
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

describe('AIProvidersPanel — mode selector & sections', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupDefaultMocks();
  });

  it('renders mode selector with three options', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-mode-selector')
      ).toBeInTheDocument();
    });
    expect(
      screen.getByTestId('ai-providers-panel-mode-option-local')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('ai-providers-panel-mode-option-cloud')
    ).toBeInTheDocument();
    expect(
      screen.getByTestId('ai-providers-panel-mode-option-ollama')
    ).toBeInTheDocument();
  });

  it('marks active mode section as data-active=true and others false', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-section-local')
      ).toHaveAttribute('data-active', 'true');
    });
    expect(
      screen.getByTestId('ai-providers-panel-section-cloud')
    ).toHaveAttribute('data-active', 'false');
    expect(
      screen.getByTestId('ai-providers-panel-section-ollama')
    ).toHaveAttribute('data-active', 'false');
  });

  it('switching to Cloud with no consent opens confirmation dialog', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() =>
      expect(
        screen.getByTestId('ai-providers-panel-mode-radio-cloud')
      ).toBeInTheDocument()
    );
    fireEvent.click(screen.getByTestId('ai-providers-panel-mode-option-cloud'));
    await waitFor(() =>
      expect(
        screen.getByTestId('ai-providers-panel-cloud-confirm-confirm')
      ).toBeInTheDocument()
    );
    // settingsUpdate should NOT yet have been called with mode=cloud
    const modeUpdateCall = mockSettingsUpdate.mock.calls.find(
      (call) => 'ai.mode' in (call[0] ?? {})
    );
    expect(modeUpdateCall).toBeUndefined();
  });

  it('confirming Cloud consent persists consent + mode', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() =>
      expect(
        screen.getByTestId('ai-providers-panel-mode-radio-cloud')
      ).toBeInTheDocument()
    );
    fireEvent.click(screen.getByTestId('ai-providers-panel-mode-option-cloud'));
    await waitFor(() =>
      expect(
        screen.getByTestId('ai-providers-panel-cloud-confirm-confirm')
      ).toBeInTheDocument()
    );
    fireEvent.click(
      screen.getByTestId('ai-providers-panel-cloud-confirm-confirm')
    );
    await waitFor(() => {
      expect(mockSettingsUpdate).toHaveBeenCalledWith({
        'ai.cloudConsented': true,
      });
    });
    await waitFor(() => {
      expect(mockSettingsUpdate).toHaveBeenCalledWith({
        key: 'ai.mode',
        value: 'cloud',
      });
      expect(mockSettingsUpdate).toHaveBeenCalledWith({
        key: 'ai.cloudProvider',
        value: 'anthropic',
      });
    });
  });

  it('switching to Ollama persists mode immediately (no consent needed)', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() =>
      expect(
        screen.getByTestId('ai-providers-panel-mode-radio-ollama')
      ).toBeInTheDocument()
    );
    fireEvent.click(
      screen.getByTestId('ai-providers-panel-mode-option-ollama')
    );
    await waitFor(() => {
      expect(mockSettingsUpdate).toHaveBeenCalledWith({
        key: 'ai.mode',
        value: 'ollama',
      });
    });
  });

  it('SLM-missing warning shows when user explicitly deleted the model', async () => {
    vi.clearAllMocks();
    setupDefaultMocks({ 'ai.localModelDeleted': true });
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
        screen.getByTestId('ai-providers-panel-slm-missing-warning')
      ).toBeInTheDocument();
    });
    expect(
      screen.getByTestId('ai-providers-panel-redownload-btn')
    ).toBeInTheDocument();
  });

  it('auto-downloads (no warning, no Re-download button) when SLM never installed', async () => {
    vi.clearAllMocks();
    setupDefaultMocks({ 'ai.localModelDeleted': false });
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
    // Let mount effects settle
    await waitFor(() => {
      expect(mockRedownloadLocalModel).toHaveBeenCalled();
    });
    expect(
      screen.queryByTestId('ai-providers-panel-slm-missing-warning')
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('ai-providers-panel-redownload-btn')
    ).not.toBeInTheDocument();
  });

  it('cloud scope notice is rendered inside Cloud section when expanded', async () => {
    vi.clearAllMocks();
    setupDefaultMocks({ 'ai.mode': 'cloud', 'ai.cloudConsented': true });
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-cloud-scope-notice')
      ).toBeInTheDocument();
    });
    // Cloud is active, others collapsed
    expect(
      screen.getByTestId('ai-providers-panel-section-cloud')
    ).toHaveAttribute('data-active', 'true');
    expect(
      screen.getByTestId('ai-providers-panel-section-local')
    ).toHaveAttribute('data-active', 'false');
  });

  it('migration banner appears when mode=local and a cloud key is saved', async () => {
    vi.clearAllMocks();
    mockHasApiKey.mockResolvedValue({
      success: true,
      data: { anthropic: true, openai: false, mistral: false },
    });
    mockGetMaskedApiKey.mockResolvedValue({
      success: true,
      data: { maskedKey: 'sk-ant-****' },
    });
    setupDefaultMocks();
    mockHasApiKey.mockResolvedValue({
      success: true,
      data: { anthropic: true, openai: false, mistral: false },
    });
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() => {
      expect(
        screen.getByTestId('ai-providers-panel-migration-banner')
      ).toBeInTheDocument();
    });
    fireEvent.click(
      screen.getByTestId('ai-providers-panel-migration-banner-dismiss')
    );
    await waitFor(() => {
      expect(mockSettingsUpdate).toHaveBeenCalledWith({
        'ai.modeBannerDismissed': true,
      });
    });
  });

  it('migration banner does NOT appear when banner is dismissed', async () => {
    vi.clearAllMocks();
    setupDefaultMocks({ 'ai.modeBannerDismissed': true });
    mockHasApiKey.mockResolvedValue({
      success: true,
      data: { anthropic: true, openai: false, mistral: false },
    });
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() =>
      expect(
        screen.getByTestId('ai-providers-panel-mode-selector')
      ).toBeInTheDocument()
    );
    expect(
      screen.queryByTestId('ai-providers-panel-migration-banner')
    ).not.toBeInTheDocument();
  });

  it('changing cloud provider while in Cloud mode persists the new provider', async () => {
    vi.clearAllMocks();
    setupDefaultMocks({
      'ai.mode': 'cloud',
      'ai.cloudConsented': true,
      'ai.cloudProvider': 'anthropic',
    });
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() =>
      expect(
        screen.getByTestId('ai-providers-panel-cloud-provider-select')
      ).toBeInTheDocument()
    );
    // Trigger the select with fireEvent.change via its underlying native element
    // The custom Select wraps a native select — query it by the hidden node
    const select = screen
      .getByTestId('ai-providers-panel-cloud-provider-select')
      .querySelector('select');
    if (select) {
      fireEvent.change(select, { target: { value: 'openai' } });
      await waitFor(() => {
        expect(mockSettingsUpdate).toHaveBeenCalledWith(
          expect.objectContaining({ 'ai.cloudProvider': 'openai' })
        );
      });
    }
  });

  it('clicking inactive section header expands it read-only', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);
    await waitFor(() =>
      expect(
        screen.getByTestId('ai-providers-panel-section-cloud')
      ).toBeInTheDocument()
    );
    const cloudSection = screen.getByTestId('ai-providers-panel-section-cloud');
    // Scope notice should NOT be visible while collapsed
    expect(
      screen.queryByTestId('ai-providers-panel-cloud-scope-notice')
    ).not.toBeInTheDocument();
    fireEvent.click(cloudSection.querySelector('[class*="cursor-pointer"]')!);
    await waitFor(() =>
      expect(
        screen.getByTestId('ai-providers-panel-cloud-scope-notice')
      ).toBeInTheDocument()
    );
  });
});
