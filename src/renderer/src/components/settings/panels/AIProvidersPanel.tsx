// SPDX-License-Identifier: EUPL-1.2
/**
 * AIProvidersPanel — single-mode AI configuration.
 *
 * The user picks exactly one mode (Local SLM / Cloud / Ollama). The inactive
 * sections collapse into a one-line summary; clicking them expands read-only
 * so users can inspect state without switching. Cloud allows exactly one
 * active provider at a time (Anthropic / OpenAI / Mistral).
 *
 * Embeddings, entity extraction, and duplicate detection always run on the
 * local Transformers.js SLM regardless of mode — this is a hard invariant
 * enforced server-side (AIProviderManager).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Cpu, Cloud, Server, ChevronDown, ChevronRight } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  RadioGroup,
  RadioGroupItem,
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../../ui';
import { aiClient, settingsClient } from '../../../ipc/clients';
import { useLocalModelDownload } from './useLocalModelDownload';
import type {
  AIMode,
  ProviderName,
  ProviderState,
  TokenUsage,
  AIProvidersPanelProps,
} from './AIProvidersPanel.types';
import {
  PROVIDER_LABELS,
  ALL_PROVIDERS,
  createInitialProviderState,
  formatBytes,
} from './AIProvidersPanel.types';
import { UsageCard } from './UsageCard';
import {
  LocalContent,
  CloudContent,
  OllamaContent,
} from './AIProvidersPanel.sections';

export type { AIProvidersPanelProps } from './AIProvidersPanel.types';
export { formatBytes } from './AIProvidersPanel.types';

const MODE_OPTIONS: ReadonlyArray<{
  value: AIMode;
  labelKey: string;
  summaryKey: string;
  descriptionKey: string;
  icon: typeof Cpu;
}> = [
  {
    value: 'local',
    labelKey: 'settings.aiProviders.mode.local.label',
    summaryKey: 'settings.aiProviders.mode.local.summary',
    descriptionKey: 'settings.aiProviders.mode.local.description',
    icon: Cpu,
  },
  {
    value: 'cloud',
    labelKey: 'settings.aiProviders.mode.cloud.label',
    summaryKey: 'settings.aiProviders.mode.cloud.summary',
    descriptionKey: 'settings.aiProviders.mode.cloud.description',
    icon: Cloud,
  },
  {
    value: 'ollama',
    labelKey: 'settings.aiProviders.mode.ollama.label',
    summaryKey: 'settings.aiProviders.mode.ollama.summary',
    descriptionKey: 'settings.aiProviders.mode.ollama.description',
    icon: Server,
  },
];

function isAIMode(value: unknown): value is AIMode {
  return value === 'local' || value === 'cloud' || value === 'ollama';
}

function isProviderName(value: unknown): value is ProviderName {
  return value === 'anthropic' || value === 'openai' || value === 'mistral';
}

const AIProvidersPanel: React.FC<AIProvidersPanelProps> = ({
  showMessage,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  const testIdBase = dataTestId || 'ai-providers-panel';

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
      const result = (await settingsClient['get-all']()) as any;
      if (!result?.success || !result.data) return;
      const d = result.data;
      if (isAIMode(d['ai.mode'])) setMode(d['ai.mode']);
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

  const hasAnyCloudKey =
    providers.anthropic.hasKey ||
    providers.openai.hasKey ||
    providers.mistral.hasKey;
  const canDeleteLocalModel =
    localModelInstalled &&
    (ollamaRunning || (cloudConsented && hasAnyCloudKey));
  const fallbackProvider = useMemo(() => {
    if (ollamaRunning) return 'Ollama';
    if (providers.anthropic.hasKey) return t(PROVIDER_LABELS.anthropic);
    if (providers.openai.hasKey) return t(PROVIDER_LABELS.openai);
    if (providers.mistral.hasKey) return t(PROVIDER_LABELS.mistral);
    return '';
  }, [ollamaRunning, providers, t]);

  const persistMode = useCallback(
    async (nextMode: AIMode, nextCloudProvider: ProviderName) => {
      try {
        await settingsClient.update({
          'ai.mode': nextMode,
          'ai.cloudProvider': nextCloudProvider,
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
    (value: string) => {
      if (!isAIMode(value) || value === mode) return;
      if (value === 'cloud' && !cloudConsented) {
        setPendingMode(value);
        setCloudConfirmOpen(true);
        return;
      }
      void persistMode(value, cloudProvider);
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
    (value: string) => {
      if (!isProviderName(value)) return;
      void persistMode(mode, value);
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

  const renderSection = (value: AIMode) => {
    const opt = MODE_OPTIONS.find((o) => o.value === value)!;
    const Icon = opt.icon;
    const isActive = mode === value;
    const isExpanded = isActive || expandedInactive.has(value);
    const testId = `${testIdBase}-section-${value}`;

    const body = () => {
      if (value === 'local') {
        return (
          <LocalContent
            readOnly={!isActive}
            testIdBase={testIdBase}
            t={t}
            localModelInstalled={localModelInstalled}
            localModelSize={localModelSize}
            localModelDeletedByUser={localModelDeletedByUser}
            deleteDialogOpen={deleteDialogOpen}
            setDeleteDialogOpen={setDeleteDialogOpen}
            onDeleteLocalModel={handleDeleteLocalModel}
            canDeleteLocalModel={!!canDeleteLocalModel}
            deleting={deleting}
            fallbackProvider={fallbackProvider}
            onRedownload={handleRedownload}
            download={download}
          />
        );
      }
      if (value === 'cloud') {
        return (
          <CloudContent
            readOnly={!isActive}
            testIdBase={testIdBase}
            t={t}
            cloudProvider={cloudProvider}
            providers={providers}
            onCloudProviderChange={handleCloudProviderChange}
            onKeyChange={handleKeyChange}
            onToggleShow={handleToggleShow}
            onTestConnection={handleTestConnection}
            onSaveKey={handleSaveKey}
            onDeleteKey={handleDeleteKey}
          />
        );
      }
      return (
        <OllamaContent
          readOnly={!isActive}
          testIdBase={testIdBase}
          t={t}
          ollamaRunning={ollamaRunning}
          ollamaChecking={ollamaChecking}
          onRefresh={loadOllamaStatus}
        />
      );
    };

    return (
      <Card
        data-testid={testId}
        data-mode-section={value}
        data-active={isActive}
      >
        <CardHeader
          className={isActive ? '' : 'cursor-pointer'}
          onClick={isActive ? undefined : () => toggleInactive(value)}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {!isActive &&
                (isExpanded ? (
                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                ))}
              <Icon className="h-5 w-5" aria-hidden="true" />
              <CardTitle className="text-sm font-medium">
                {t(opt.labelKey)}
              </CardTitle>
            </div>
            {!isActive && (
              <Badge variant="secondary" className="text-xs">
                {t('settings.aiProviders.mode.readOnlyBadge')}
              </Badge>
            )}
          </div>
          <CardDescription className="text-xs">
            {isActive ? t(opt.descriptionKey) : t(opt.summaryKey)}
          </CardDescription>
        </CardHeader>
        {isExpanded && (
          <CardContent>
            {!isActive && (
              <p className="text-xs text-muted-foreground italic mb-3">
                {t('settings.aiProviders.mode.switchToEdit')}
              </p>
            )}
            {body()}
          </CardContent>
        )}
      </Card>
    );
  };

  const showMigrationBanner =
    !modeBannerDismissed && mode === 'local' && hasAnyCloudKey;

  return (
    <div className="space-y-6" data-testid={testIdBase}>
      {showMigrationBanner && (
        <Card
          className="border-blue-500/40 bg-blue-500/5"
          data-testid={`${testIdBase}-migration-banner`}
        >
          <CardContent className="pt-4 flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="font-medium text-sm">
                {t('settings.aiProviders.mode.migrationBanner.title')}
              </div>
              <p className="text-xs text-muted-foreground">
                {t('settings.aiProviders.mode.migrationBanner.body')}
              </p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleDismissBanner}
              data-testid={`${testIdBase}-migration-banner-dismiss`}
            >
              {t('settings.aiProviders.mode.migrationBanner.dismiss')}
            </Button>
          </CardContent>
        </Card>
      )}

      <Card data-testid={`${testIdBase}-mode-selector`}>
        <CardHeader>
          <CardTitle className="text-sm font-medium">
            {t('settings.aiProviders.mode.title')}
          </CardTitle>
          <CardDescription className="text-xs">
            {t('settings.aiProviders.mode.description')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RadioGroup
            value={mode}
            onValueChange={handleModeChange}
            className="grid grid-cols-1 md:grid-cols-3 gap-3"
            aria-label={t('settings.aiProviders.mode.title')}
          >
            {MODE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const isSelected = mode === opt.value;
              return (
                <div
                  key={opt.value}
                  // `value` is used by RadioGroup's cloneElement to wire
                  // onValueChange — the outer RadioGroup overwrites onClick
                  // via cloneElement, so we rely on that instead of a local
                  // handler here.
                  {...{ value: opt.value }}
                  className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                    isSelected
                      ? 'border-primary bg-primary/5'
                      : 'border-input hover:bg-muted/50'
                  }`}
                  data-testid={`${testIdBase}-mode-option-${opt.value}`}
                >
                  <RadioGroupItem
                    id={`${testIdBase}-mode-${opt.value}`}
                    value={opt.value}
                    data-testid={`${testIdBase}-mode-radio-${opt.value}`}
                  />
                  <div className="flex-1 space-y-1">
                    <div className="flex items-center gap-2 font-medium text-sm">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {t(opt.labelKey)}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {t(opt.summaryKey)}
                    </p>
                  </div>
                </div>
              );
            })}
          </RadioGroup>
        </CardContent>
      </Card>

      {MODE_OPTIONS.map((opt) => (
        <React.Fragment key={opt.value}>
          {renderSection(opt.value)}
        </React.Fragment>
      ))}

      <AlertDialog open={cloudConfirmOpen} onOpenChange={setCloudConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('settings.aiProviders.mode.cloudConfirm.title')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('settings.aiProviders.mode.cloudConfirm.body')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel
              onClick={handleCloudConfirmCancel}
              data-testid={`${testIdBase}-cloud-confirm-cancel`}
            >
              {t('settings.aiProviders.mode.cloudConfirm.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleCloudConfirm}
              data-testid={`${testIdBase}-cloud-confirm-confirm`}
            >
              {t('settings.aiProviders.mode.cloudConfirm.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {mode === 'cloud' && (
        <UsageCard
          usage={usage}
          onReset={handleResetUsage}
          testIdBase={testIdBase}
        />
      )}
    </div>
  );
};

export default AIProvidersPanel;
