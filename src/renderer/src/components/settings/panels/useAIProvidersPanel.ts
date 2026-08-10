// SPDX-License-Identifier: EUPL-1.2
/**
 * useAIProvidersPanel — state + handlers for AIProvidersPanel.
 *
 * Extracted from AIProvidersPanel.tsx to keep the view component under the
 * 500-line FILE_SIZE budget. Pure state/handler hook — no JSX, no behavior
 * change vs the inline implementation.
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import type { TFunction } from 'i18next';
import { CLOUD_AI_PROVIDERS_ENABLED } from '../../../../../shared/featureFlags';
import { aiClient, settingsClient } from '../../../ipc/clients';
import { useLocalModelDownload } from './useLocalModelDownload';
import {
  ALL_PROVIDERS,
  PROVIDER_LABELS,
  createInitialProviderState,
  formatBytes,
} from './AIProvidersPanel.types';
import type {
  AIMode,
  ProviderName,
  ProviderState,
  TokenUsage,
} from './AIProvidersPanel.types';

type ShowMessage = (type: 'info' | 'error' | 'success', text: string) => void;

/**
 * Modes the UI may enter. While `CLOUD_AI_PROVIDERS_ENABLED` is false a
 * stored `ai.mode === 'cloud'` is NOT selectable — it resolves to the default
 * ('local'), mirroring the backend's fail-closed resolution in
 * LLMProviderRegistry / AIProviderManager.
 */
function isSelectableAIMode(value: unknown): value is AIMode {
  if (value === 'local' || value === 'ollama') return true;
  return value === 'cloud' && CLOUD_AI_PROVIDERS_ENABLED;
}

function isProviderName(value: unknown): value is ProviderName {
  return value === 'anthropic' || value === 'openai' || value === 'mistral';
}

interface Options {
  showMessage: ShowMessage;
  t: TFunction;
}

export function useAIProvidersPanel({ showMessage, t }: Options) {
  const [mode, setMode] = useState<AIMode>('local');
  const [cloudProvider, setCloudProvider] = useState<ProviderName>('anthropic');
  const [pendingMode, setPendingMode] = useState<AIMode | null>(null);
  const [cloudConfirmOpen, setCloudConfirmOpen] = useState(false);
  const [modeBannerDismissed, setModeBannerDismissed] = useState(false);
  const [expandedInactive, setExpandedInactive] = useState<Set<AIMode>>(
    new Set()
  );

  const [providers, setProviders] = useState<
    Record<ProviderName, ProviderState>
  >({
    anthropic: createInitialProviderState(),
    openai: createInitialProviderState(),
    mistral: createInitialProviderState(),
  });
  const [ollamaRunning, setOllamaRunning] = useState(false);
  const [ollamaChecking, setOllamaChecking] = useState(false);
  const [cloudConsented, setCloudConsented] = useState(false);
  const [localModelInstalled, setLocalModelInstalled] = useState(true);
  const [localModelSize, setLocalModelSize] = useState(0);
  const [localModelDeletedByUser, setLocalModelDeletedByUser] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [usage, setUsage] = useState<TokenUsage>({
    anthropic: { prompt: 0, completion: 0 },
    openai: { prompt: 0, completion: 0 },
    mistral: { prompt: 0, completion: 0 },
    resetDate: null,
  });

  const loadProviderStatus = useCallback(async () => {
    // Cloud tier hidden — never query key status or masked keys.
    if (!CLOUD_AI_PROVIDERS_ENABLED) return;
    try {
      const result = (await aiClient.hasApiKey()) as any;
      if (!result?.success || !result.data) return;
      const data = result.data as Record<string, boolean>;
      setProviders((prev) => {
        const next = { ...prev };
        for (const p of ALL_PROVIDERS) {
          next[p] = { ...next[p], hasKey: !!data[p] };
        }
        return next;
      });
      for (const p of ALL_PROVIDERS) {
        if (data[p]) {
          const masked = (await aiClient.getMaskedApiKey({
            provider: p,
          })) as any;
          if (masked?.success && masked.data?.maskedKey) {
            setProviders((prev) => ({
              ...prev,
              [p]: { ...prev[p], maskedKey: masked.data.maskedKey },
            }));
          }
        }
      }
    } catch {
      /* silently handle */
    }
  }, []);

  const loadOllamaStatus = useCallback(async () => {
    setOllamaChecking(true);
    try {
      const result = (await aiClient.getOllamaStatus()) as any;
      setOllamaRunning(!!result?.data?.running);
    } catch {
      setOllamaRunning(false);
    } finally {
      setOllamaChecking(false);
    }
  }, []);

  const loadLocalModelInfo = useCallback(async () => {
    try {
      const result = (await aiClient.getLocalModelInfoV2()) as any;
      if (result?.success && result.data) {
        setLocalModelInstalled(result.data.installed);
        setLocalModelSize(result.data.sizeBytes || 0);
      }
    } catch {
      /* not available */
    }
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const result = (await settingsClient.getAll()) as any;
      if (!result?.success || !result.data) return;
      const d = result.data;
      if (isSelectableAIMode(d['ai.mode'])) setMode(d['ai.mode']);
      if (isProviderName(d['ai.cloudProvider'])) {
        setCloudProvider(d['ai.cloudProvider']);
      }
      setModeBannerDismissed(
        d['ai.modeBannerDismissed'] === true ||
          d['ai.modeBannerDismissed'] === 'true'
      );
      setCloudConsented(
        d['ai.cloudConsented'] === true || d['ai.cloudConsented'] === 'true'
      );
      setLocalModelDeletedByUser(
        d['ai.localModelDeleted'] === true ||
          d['ai.localModelDeleted'] === 'true'
      );
      setUsage({
        anthropic: {
          prompt: Number(d['ai.usage.anthropic.promptTokens']) || 0,
          completion: Number(d['ai.usage.anthropic.completionTokens']) || 0,
        },
        openai: {
          prompt: Number(d['ai.usage.openai.promptTokens']) || 0,
          completion: Number(d['ai.usage.openai.completionTokens']) || 0,
        },
        mistral: {
          prompt: Number(d['ai.usage.mistral.promptTokens']) || 0,
          completion: Number(d['ai.usage.mistral.completionTokens']) || 0,
        },
        resetDate: d['ai.usage.resetDate'] || null,
      });
    } catch {
      /* defaults */
    }
  }, []);

  useEffect(() => {
    loadProviderStatus();
    loadOllamaStatus();
    loadLocalModelInfo();
    loadSettings();
  }, [loadProviderStatus, loadOllamaStatus, loadLocalModelInfo, loadSettings]);

  const { download, handleRedownload } = useLocalModelDownload({
    mode,
    localModelInstalled,
    localModelDeletedByUser,
    setLocalModelDeletedByUser,
    loadLocalModelInfo,
    showMessage,
    t,
  });

  // While the cloud tier is hidden, a stored cloud key is unreachable at
  // runtime, so it must not surface anywhere (migration banner) nor count as
  // a fallback that would allow deleting the local model.
  const hasAnyCloudKey =
    CLOUD_AI_PROVIDERS_ENABLED &&
    (providers.anthropic.hasKey ||
      providers.openai.hasKey ||
      providers.mistral.hasKey);
  const canDeleteLocalModel =
    localModelInstalled &&
    (ollamaRunning || (cloudConsented && hasAnyCloudKey));
  const fallbackProvider = useMemo(() => {
    if (ollamaRunning) return 'Ollama';
    if (!CLOUD_AI_PROVIDERS_ENABLED) return '';
    if (providers.anthropic.hasKey) return t(PROVIDER_LABELS.anthropic);
    if (providers.openai.hasKey) return t(PROVIDER_LABELS.openai);
    if (providers.mistral.hasKey) return t(PROVIDER_LABELS.mistral);
    return '';
  }, [ollamaRunning, providers, t]);

  const persistMode = useCallback(
    async (nextMode: AIMode, nextCloudProvider: ProviderName) => {
      try {
        // Use individual key-value updates (direct setSetting path in handler)
        // rather than the bulk-object path which goes through updateSettings()
        // and its executeWithRetry transaction wrapper.
        await settingsClient.update({ key: 'ai.mode', value: nextMode });
        await settingsClient.update({
          key: 'ai.cloudProvider',
          value: nextCloudProvider,
        });
        setMode(nextMode);
        setCloudProvider(nextCloudProvider);
        setExpandedInactive(new Set());
      } catch {
        showMessage('error', t('settings.aiProviders.errors.modeUpdateFailed'));
      }
    },
    [showMessage, t]
  );

  const handleModeChange = useCallback(
    async (value: string) => {
      if (!isSelectableAIMode(value) || value === mode) return;
      if (value === 'cloud' && !cloudConsented) {
        setPendingMode(value);
        setCloudConfirmOpen(true);
        return;
      }
      await persistMode(value, cloudProvider);
    },
    [mode, cloudConsented, cloudProvider, persistMode]
  );

  const handleCloudConfirm = useCallback(async () => {
    try {
      await settingsClient.update({ 'ai.cloudConsented': true });
      setCloudConsented(true);
      setCloudConfirmOpen(false);
      if (pendingMode) {
        await persistMode(pendingMode, cloudProvider);
        setPendingMode(null);
      }
    } catch {
      showMessage('error', t('settings.aiProviders.errors.consentSaveFailed'));
    }
  }, [pendingMode, cloudProvider, persistMode, showMessage, t]);

  const handleCloudConfirmCancel = useCallback(() => {
    setCloudConfirmOpen(false);
    setPendingMode(null);
  }, []);

  const handleCloudProviderChange = useCallback(
    async (value: string) => {
      if (!isProviderName(value)) return;
      await persistMode(mode, value);
    },
    [mode, persistMode]
  );

  const toggleInactive = useCallback((value: AIMode) => {
    setExpandedInactive((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
  }, []);

  const handleDismissBanner = useCallback(async () => {
    try {
      await settingsClient.update({ 'ai.modeBannerDismissed': true });
      setModeBannerDismissed(true);
    } catch {
      /* non-critical */
    }
  }, []);

  const updateProvider = useCallback(
    (provider: ProviderName, patch: Partial<ProviderState>) => {
      setProviders((prev) => ({
        ...prev,
        [provider]: { ...prev[provider], ...patch },
      }));
    },
    []
  );

  const handleKeyChange = useCallback(
    (provider: ProviderName, key: string) => {
      updateProvider(provider, { pendingKey: key, testResult: null });
    },
    [updateProvider]
  );

  const handleToggleShow = useCallback((provider: ProviderName) => {
    setProviders((prev) => ({
      ...prev,
      [provider]: { ...prev[provider], showKey: !prev[provider].showKey },
    }));
  }, []);

  const handleTestConnection = useCallback(
    async (provider: ProviderName) => {
      const key = providers[provider].pendingKey;
      if (!key) return;
      updateProvider(provider, { testing: true, testResult: null });
      try {
        const result = (await aiClient.testConnection({
          provider,
          apiKey: key,
        })) as any;
        updateProvider(provider, {
          testing: false,
          testResult: result?.success
            ? result.data
            : { connected: false, error: result?.error || 'Unknown error' },
        });
      } catch (error) {
        updateProvider(provider, {
          testing: false,
          testResult: {
            connected: false,
            error: error instanceof Error ? error.message : 'Connection failed',
          },
        });
      }
    },
    [providers, updateProvider]
  );

  const handleSaveKey = useCallback(
    async (provider: ProviderName) => {
      const key = providers[provider].pendingKey;
      if (!key) return;
      try {
        await aiClient.saveApiKey({ provider, apiKey: key });
        updateProvider(provider, {
          hasKey: true,
          pendingKey: '',
          testResult: null,
        });
        showMessage('success', t('settings.aiProviders.cloud.keySaved'));
        const masked = (await aiClient.getMaskedApiKey({ provider })) as any;
        if (masked?.success && masked.data?.maskedKey) {
          updateProvider(provider, { maskedKey: masked.data.maskedKey });
        }
      } catch {
        showMessage('error', t('settings.aiProviders.errors.saveKeyFailed'));
      }
    },
    [providers, updateProvider, showMessage, t]
  );

  const handleDeleteKey = useCallback(
    async (provider: ProviderName) => {
      try {
        await aiClient.deleteApiKey({ provider });
        updateProvider(provider, {
          hasKey: false,
          maskedKey: null,
          pendingKey: '',
          testResult: null,
        });
        showMessage('success', t('settings.aiProviders.cloud.keyDeleted'));
      } catch {
        showMessage('error', t('settings.aiProviders.errors.deleteKeyFailed'));
      }
    },
    [updateProvider, showMessage, t]
  );

  const handleDeleteLocalModel = useCallback(async () => {
    setDeleting(true);
    try {
      const result = (await aiClient.deleteLocalModel()) as any;
      if (result?.success) {
        showMessage(
          'success',
          t('settings.aiProviders.localModel.deleted', {
            size: formatBytes(result.data?.sizeBytesFreed || 0),
          })
        );
        setLocalModelDeletedByUser(true);
        await loadLocalModelInfo();
      } else if (result?.error === 'LOCAL_MODEL_DELETE_BLOCKED_NO_FALLBACK') {
        showMessage(
          'error',
          t('settings.aiProviders.localModel.deleteBlockedNoFallback')
        );
      } else {
        showMessage('error', t('settings.aiProviders.localModel.deleteFailed'));
      }
    } catch {
      showMessage('error', t('settings.aiProviders.localModel.deleteFailed'));
    } finally {
      setDeleting(false);
      setDeleteDialogOpen(false);
    }
  }, [showMessage, t, loadLocalModelInfo]);

  const handleResetUsage = useCallback(async () => {
    try {
      await aiClient.resetUsage();
      setUsage({
        anthropic: { prompt: 0, completion: 0 },
        openai: { prompt: 0, completion: 0 },
        mistral: { prompt: 0, completion: 0 },
        resetDate: new Date().toISOString(),
      });
      showMessage('success', t('settings.aiProviders.usage.usageReset'));
    } catch {
      showMessage('error', t('settings.aiProviders.errors.resetUsageFailed'));
    }
  }, [showMessage, t]);

  return {
    // state
    mode,
    cloudProvider,
    cloudConfirmOpen,
    setCloudConfirmOpen,
    modeBannerDismissed,
    expandedInactive,
    providers,
    ollamaRunning,
    ollamaChecking,
    localModelInstalled,
    localModelSize,
    localModelDeletedByUser,
    deleteDialogOpen,
    setDeleteDialogOpen,
    deleting,
    usage,
    // derived
    hasAnyCloudKey,
    canDeleteLocalModel,
    fallbackProvider,
    // download
    download,
    handleRedownload,
    // handlers
    handleModeChange,
    handleCloudConfirm,
    handleCloudConfirmCancel,
    handleCloudProviderChange,
    toggleInactive,
    handleDismissBanner,
    handleKeyChange,
    handleToggleShow,
    handleTestConnection,
    handleSaveKey,
    handleDeleteKey,
    handleDeleteLocalModel,
    handleResetUsage,
    loadOllamaStatus,
  };
}

export type UseAIProvidersPanelReturn = ReturnType<typeof useAIProvidersPanel>;
