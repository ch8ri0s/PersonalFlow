// SPDX-License-Identifier: EUPL-1.2
/**
 * Shipped rendering of the AI Providers panel while the cloud tier is DISABLED
 * (`CLOUD_AI_PROVIDERS_ENABLED === false`, the production default — see
 * `src/shared/featureFlags.ts`).
 *
 * The panel must read as a deliberate local-only product: Ollama and the
 * embedded model only, with no trace of the cloud tier — no mode option, no
 * section, no API-key UI, and no cloud-referencing migration banner even for a
 * user who saved a cloud key before the tier was hidden.
 *
 * The enabled-tier rendering is covered in `AIProvidersPanel.test.tsx`.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';
// Required: this project uses the classic JSX transform, so `React` must be
// in scope even though it is not referenced by name.
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import AIProvidersPanel from '../../../../../src/renderer/src/components/settings/panels/AIProvidersPanel';

// ── Mocks ──

vi.mock('../../../../../src/shared/featureFlags', () => ({
  CLOUD_AI_PROVIDERS_ENABLED: false,
}));

const mockHasApiKey = vi.fn();
const mockGetMaskedApiKey = vi.fn();
const mockTestConnection = vi.fn();
const mockGetOllamaStatus = vi.fn();
const mockGetLocalModelInfoV2 = vi.fn();
const mockSettingsGetAll = vi.fn();
const mockSettingsUpdate = vi.fn();

vi.mock('../../../../../src/renderer/src/ipc/clients', () => ({
  aiClient: {
    hasApiKey: (...args: any[]) => mockHasApiKey(...args),
    getMaskedApiKey: (...args: any[]) => mockGetMaskedApiKey(...args),
    saveApiKey: vi.fn(),
    deleteApiKey: vi.fn(),
    testConnection: (...args: any[]) => mockTestConnection(...args),
    getOllamaStatus: (...args: any[]) => mockGetOllamaStatus(...args),
    getLocalModelInfoV2: (...args: any[]) => mockGetLocalModelInfoV2(...args),
    deleteLocalModel: vi.fn(),
    redownloadLocalModel: vi.fn(),
    resetUsage: vi.fn(),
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
const TEST_ID = 'ai-providers-panel';

function setupMocks(settingsOverrides: Record<string, unknown> = {}) {
  // A user who configured cloud keys before the tier was hidden.
  mockHasApiKey.mockResolvedValue({
    success: true,
    data: { anthropic: true, openai: true, mistral: true },
  });
  mockGetMaskedApiKey.mockResolvedValue({
    success: true,
    data: { maskedKey: 'sk-…abcd' },
  });
  mockGetOllamaStatus.mockResolvedValue({
    success: true,
    data: { installed: true, running: true },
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
      'ai.mode': 'local',
      'ai.cloudProvider': 'anthropic',
      'ai.modeBannerDismissed': false,
      'ai.cloudConsented': true,
      'ai.usage.resetDate': null,
      ...settingsOverrides,
    },
  });
  mockSettingsUpdate.mockResolvedValue({ success: true });
  mockTestConnection.mockResolvedValue({ success: true, data: {} });
}

describe('AIProvidersPanel — cloud tier disabled', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setupMocks();
  });

  it('offers only the two local modes and no Cloud option', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);

    await waitFor(() =>
      expect(screen.getByTestId(`${TEST_ID}-mode-selector`)).toBeTruthy()
    );

    expect(screen.queryByTestId(`${TEST_ID}-mode-option-local`)).toBeTruthy();
    expect(screen.queryByTestId(`${TEST_ID}-mode-option-ollama`)).toBeTruthy();
    expect(screen.queryByTestId(`${TEST_ID}-mode-option-cloud`)).toBeNull();
  });

  it('renders no Cloud section', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);

    await waitFor(() =>
      expect(screen.getByTestId(`${TEST_ID}-mode-selector`)).toBeTruthy()
    );

    expect(screen.queryByTestId(`${TEST_ID}-section-cloud`)).toBeNull();
    expect(screen.queryByTestId(`${TEST_ID}-section-local`)).toBeTruthy();
    expect(screen.queryByTestId(`${TEST_ID}-section-ollama`)).toBeTruthy();
  });

  it('never queries cloud key status, even though keys are stored', async () => {
    render(<AIProvidersPanel showMessage={mockShowMessage} />);

    await waitFor(() =>
      expect(screen.getByTestId(`${TEST_ID}-mode-selector`)).toBeTruthy()
    );

    // Not merely hidden in the DOM — the panel must not ask about cloud keys
    // at all while the tier is disabled.
    expect(mockHasApiKey).not.toHaveBeenCalled();
    expect(mockGetMaskedApiKey).not.toHaveBeenCalled();
  });

  it('does not show the cloud migration banner for a user with stored cloud keys', async () => {
    // mode='local' + stored cloud keys is exactly the condition that renders
    // the banner while the cloud tier is enabled.
    render(<AIProvidersPanel showMessage={mockShowMessage} />);

    await waitFor(() =>
      expect(screen.getByTestId(`${TEST_ID}-mode-selector`)).toBeTruthy()
    );

    expect(screen.queryByTestId(`${TEST_ID}-migration-banner`)).toBeNull();
  });

  it('falls back to local when the stored mode is cloud', async () => {
    setupMocks({ 'ai.mode': 'cloud' });

    render(<AIProvidersPanel showMessage={mockShowMessage} />);

    await waitFor(() =>
      expect(screen.getByTestId(`${TEST_ID}-mode-selector`)).toBeTruthy()
    );

    // A leftover 'cloud' setting must not select a mode the UI cannot show,
    // mirroring the fail-closed resolution in LLMProviderRegistry.
    expect(
      screen.getByTestId(`${TEST_ID}-section-local`).getAttribute('data-active')
    ).toBe('true');
    expect(screen.queryByTestId(`${TEST_ID}-section-cloud`)).toBeNull();
  });
});
