// SPDX-License-Identifier: EUPL-1.2
/**
 * AIProvidersPanel - Cloud AI provider configuration, consent, usage tracking,
 * and local model management (Story 29.4)
 */

import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Eye,
  EyeOff,
  Loader2,
  Download,
  Cpu,
  Cloud,
  Server,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Separator,
  Switch,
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
import DeleteLocalModelDialog from './DeleteLocalModelDialog';

// ── Types ──

type ProviderName = 'anthropic' | 'openai' | 'mistral';

interface ProviderState {
  hasKey: boolean;
  maskedKey: string | null;
  showKey: boolean;
  pendingKey: string;
  testing: boolean;
  testResult: { connected: boolean; modelName?: string; error?: string } | null;
}

interface TokenUsage {
  anthropic: { prompt: number; completion: number };
  openai: { prompt: number; completion: number };
  mistral: { prompt: number; completion: number };
  resetDate: string | null;
}

export interface AIProvidersPanelProps {
  showMessage: (type: 'info' | 'error' | 'success', message: string) => void;
  'data-testid'?: string;
}

// ── Helpers ──

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

const PROVIDER_LABELS: Record<ProviderName, string> = {
  anthropic: 'settings.aiProviders.cloud.anthropic',
  openai: 'settings.aiProviders.cloud.openai',
  mistral: 'settings.aiProviders.cloud.mistral',
};

const ALL_PROVIDERS: ProviderName[] = ['anthropic', 'openai', 'mistral'];

function createInitialProviderState(): ProviderState {
  return {
    hasKey: false,
    maskedKey: null,
    showKey: false,
    pendingKey: '',
    testing: false,
    testResult: null,
  };
}

// ── Provider Card Sub-Component ──

interface ProviderCardProps {
  provider: ProviderName;
  state: ProviderState;
  onKeyChange: (provider: ProviderName, key: string) => void;
  onToggleShow: (provider: ProviderName) => void;
  onTestConnection: (provider: ProviderName) => void;
  onSaveKey: (provider: ProviderName) => void;
  onDeleteKey: (provider: ProviderName) => void;
}

const ProviderCard: React.FC<ProviderCardProps> = ({
  provider,
  state,
  onKeyChange,
  onToggleShow,
  onTestConnection,
  onSaveKey,
  onDeleteKey,
}) => {
  const { t } = useTranslation();
  const testId = `ai-providers-${provider}`;

  return (
    <div className="space-y-3" data-testid={testId}>
      <div className="flex items-center justify-between">
        <Label className="text-sm font-medium">
          {t(PROVIDER_LABELS[provider])}
        </Label>
        <Badge
          variant={state.hasKey ? 'default' : 'secondary'}
          data-testid={`${testId}-status`}
        >
          {state.hasKey
            ? t('settings.aiProviders.cloud.keyConfigured')
            : t('settings.aiProviders.cloud.keyNotConfigured')}
        </Badge>
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Input
            type={state.showKey ? 'text' : 'password'}
            value={
              state.pendingKey ||
              (state.hasKey && !state.showKey ? state.maskedKey || '' : '')
            }
            onChange={(e) => onKeyChange(provider, e.target.value)}
            placeholder={t('settings.aiProviders.cloud.apiKeyPlaceholder')}
            className="pr-10"
            data-testid={`${testId}-key-input`}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="absolute right-0 top-0 h-full px-3 py-2"
            onClick={() => onToggleShow(provider)}
            aria-label={
              state.showKey
                ? t('settings.aiProviders.cloud.hideKey')
                : t('settings.aiProviders.cloud.showKey')
            }
            data-testid={`${testId}-toggle-key`}
          >
            {state.showKey ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={!state.pendingKey || state.testing}
          onClick={() => onTestConnection(provider)}
          data-testid={`${testId}-test-btn`}
        >
          {state.testing ? (
            <>
              <Loader2
                className="h-4 w-4 animate-spin mr-1"
                aria-hidden="true"
              />
              {t('settings.aiProviders.cloud.testing')}
            </>
          ) : (
            t('settings.aiProviders.cloud.testConnection')
          )}
        </Button>
      </div>

      {state.testResult && (
        <div
          className="flex items-center gap-2 text-sm"
          data-testid={`${testId}-test-result`}
        >
          {state.testResult.connected ? (
            <>
              <CheckCircle2
                className="h-4 w-4 text-green-600"
                aria-hidden="true"
              />
              <span className="text-green-600">
                {t('settings.aiProviders.cloud.connected')}
                {state.testResult.modelName && (
                  <span className="ml-1 text-muted-foreground">
                    (
                    {t('settings.aiProviders.cloud.modelName', {
                      model: state.testResult.modelName,
                    })}
                    )
                  </span>
                )}
              </span>
            </>
          ) : (
            <>
              <XCircle className="h-4 w-4 text-red-600" aria-hidden="true" />
              <span className="text-red-600">
                {state.testResult.error ||
                  t('settings.aiProviders.cloud.connectionFailed')}
              </span>
            </>
          )}
        </div>
      )}

      <div className="flex gap-2 justify-end">
        {state.pendingKey && state.testResult?.connected && (
          <Button
            size="sm"
            onClick={() => onSaveKey(provider)}
            data-testid={`${testId}-save-btn`}
          >
            {t('settings.aiProviders.cloud.saveKey')}
          </Button>
        )}
        {state.hasKey && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onDeleteKey(provider)}
            data-testid={`${testId}-delete-btn`}
          >
            {t('settings.aiProviders.cloud.deleteKey')}
          </Button>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {t('settings.aiProviders.cloud.keySecureNote')}
      </p>
    </div>
  );
};

// ── Token Usage Card Sub-Component ──

interface UsageCardProps {
  usage: TokenUsage;
  onReset: () => void;
  testIdBase: string;
}

const UsageCard: React.FC<UsageCardProps> = ({
  usage,
  onReset,
  testIdBase,
}) => {
  const { t } = useTranslation();
  const totalAll = ALL_PROVIDERS.reduce(
    (sum, p) => sum + usage[p].prompt + usage[p].completion,
    0
  );

  return (
    <Card data-testid={`${testIdBase}-usage`}>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-sm font-medium">
              {t('settings.aiProviders.usage.title')}
            </CardTitle>
            <CardDescription className="text-xs">
              {t('settings.aiProviders.usage.description')}
            </CardDescription>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={onReset}
            data-testid={`${testIdBase}-usage-reset`}
          >
            {t('settings.aiProviders.usage.resetUsage')}
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {ALL_PROVIDERS.map((provider) => {
            const u = usage[provider];
            const total = u.prompt + u.completion;
            if (total === 0) return null;
            return (
              <div
                key={provider}
                className="space-y-1"
                data-testid={`${testIdBase}-usage-${provider}`}
              >
                <div className="flex items-center justify-between text-sm">
                  <span className="font-medium">
                    {t(PROVIDER_LABELS[provider])}
                  </span>
                  <span className="text-muted-foreground">
                    {total.toLocaleString()}{' '}
                    {t('settings.aiProviders.usage.totalTokens')}
                  </span>
                </div>
                <div className="flex gap-4 text-xs text-muted-foreground">
                  <span>
                    {t('settings.aiProviders.usage.promptTokens')}:{' '}
                    {u.prompt.toLocaleString()}
                  </span>
                  <span>
                    {t('settings.aiProviders.usage.completionTokens')}:{' '}
                    {u.completion.toLocaleString()}
                  </span>
                </div>
              </div>
            );
          })}
          {totalAll === 0 && (
            <p className="text-sm text-muted-foreground">
              {t('settings.aiProviders.usage.noUsage')}
            </p>
          )}
          {usage.resetDate && (
            <p className="text-xs text-muted-foreground">
              {t('settings.aiProviders.usage.lastReset', {
                date: new Date(usage.resetDate).toLocaleDateString(),
              })}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

// ── Main Panel ──

const AIProvidersPanel: React.FC<AIProvidersPanelProps> = ({
  showMessage,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  const testIdBase = dataTestId || 'ai-providers-panel';

  // ── State ──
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
  const [consentDialogOpen, setConsentDialogOpen] = useState(false);
  const [localModelInstalled, setLocalModelInstalled] = useState(true);
  const [localModelSize, setLocalModelSize] = useState(0);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [redownloading, setRedownloading] = useState(false);
  const [usage, setUsage] = useState<TokenUsage>({
    anthropic: { prompt: 0, completion: 0 },
    openai: { prompt: 0, completion: 0 },
    mistral: { prompt: 0, completion: 0 },
    resetDate: null,
  });

  // ── Data Loading ──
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
      setCloudConsented(
        d['ai.cloudConsented'] === true || d['ai.cloudConsented'] === 'true'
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

  // ── Provider Handlers ──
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

  // ── Consent Handlers ──
  const handleConsentToggle = useCallback(
    async (checked: boolean) => {
      if (checked) {
        setConsentDialogOpen(true);
        return;
      }
      try {
        await settingsClient.update({ 'ai.cloudConsented': false });
        setCloudConsented(false);
        showMessage('info', t('settings.aiProviders.consent.revokedMessage'));
      } catch {
        showMessage(
          'error',
          t('settings.aiProviders.errors.consentUpdateFailed')
        );
      }
    },
    [showMessage, t]
  );

  const handleConsentConfirm = useCallback(async () => {
    try {
      await settingsClient.update({ 'ai.cloudConsented': true });
      setCloudConsented(true);
      setConsentDialogOpen(false);
      showMessage('success', t('settings.aiProviders.consent.enabled'));
    } catch {
      showMessage('error', t('settings.aiProviders.errors.consentSaveFailed'));
    }
  }, [showMessage, t]);

  // ── Local Model Handlers ──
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

  const handleRedownload = useCallback(async () => {
    setRedownloading(true);
    try {
      const result = (await aiClient.redownloadLocalModel()) as any;
      if (result?.success) {
        showMessage(
          'success',
          t('settings.aiProviders.localModel.downloadComplete')
        );
        await loadLocalModelInfo();
      } else {
        showMessage(
          'error',
          t('settings.aiProviders.localModel.downloadFailed')
        );
      }
    } catch {
      showMessage('error', t('settings.aiProviders.localModel.downloadFailed'));
    } finally {
      setRedownloading(false);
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

  const hasAnyCloudKey =
    providers.anthropic.hasKey ||
    providers.openai.hasKey ||
    providers.mistral.hasKey;
  const canDeleteLocalModel =
    localModelInstalled &&
    (ollamaRunning || (cloudConsented && hasAnyCloudKey));
  const fallbackProvider = ollamaRunning
    ? 'Ollama'
    : providers.anthropic.hasKey
      ? t(PROVIDER_LABELS.anthropic)
      : providers.openai.hasKey
        ? t(PROVIDER_LABELS.openai)
        : providers.mistral.hasKey
          ? t(PROVIDER_LABELS.mistral)
          : '';

  return (
    <div className="space-y-6" data-testid={testIdBase}>
      {/* ── 3-Tier Status Overview ── */}
      <Card data-testid={`${testIdBase}-tier-status`}>
        <CardHeader>
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Cpu className="h-5 w-5" aria-hidden="true" />
            {t('settings.aiProviders.tierStatus.title')}
          </CardTitle>
          <CardDescription className="text-xs">
            {t('settings.aiProviders.description')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-4">
            <div
              className="flex flex-col items-center gap-2 p-3 rounded-lg bg-muted/50"
              data-testid={`${testIdBase}-tier-slm`}
            >
              <Cpu className="h-6 w-6" aria-hidden="true" />
              <span className="text-sm font-medium">
                {t('settings.aiProviders.tierStatus.inAppSlm')}
              </span>
              <Badge variant={localModelInstalled ? 'default' : 'secondary'}>
                {localModelInstalled
                  ? t('settings.aiProviders.tierStatus.alwaysOn')
                  : t('settings.aiProviders.localModel.notInstalled')}
              </Badge>
            </div>
            <div
              className="flex flex-col items-center gap-2 p-3 rounded-lg bg-muted/50"
              data-testid={`${testIdBase}-tier-ollama`}
            >
              <Server className="h-6 w-6" aria-hidden="true" />
              <span className="text-sm font-medium">
                {t('settings.aiProviders.tierStatus.ollama')}
              </span>
              {ollamaChecking ? (
                <Badge variant="outline">
                  <Loader2
                    className="h-3 w-3 animate-spin mr-1"
                    aria-hidden="true"
                  />
                  {t('settings.aiProviders.ollama.checking')}
                </Badge>
              ) : (
                <Badge variant={ollamaRunning ? 'default' : 'secondary'}>
                  {ollamaRunning
                    ? t('settings.aiProviders.tierStatus.detected')
                    : t('settings.aiProviders.tierStatus.notDetected')}
                </Badge>
              )}
            </div>
            <div
              className="flex flex-col items-center gap-2 p-3 rounded-lg bg-muted/50"
              data-testid={`${testIdBase}-tier-cloud`}
            >
              <Cloud className="h-6 w-6" aria-hidden="true" />
              <span className="text-sm font-medium">
                {t('settings.aiProviders.tierStatus.cloud')}
              </span>
              <Badge
                variant={
                  providers.anthropic.hasKey ||
                  providers.openai.hasKey ||
                  providers.mistral.hasKey
                    ? 'default'
                    : 'secondary'
                }
              >
                {providers.anthropic.hasKey ||
                providers.openai.hasKey ||
                providers.mistral.hasKey
                  ? t('settings.aiProviders.tierStatus.configured')
                  : t('settings.aiProviders.tierStatus.notConfigured')}
              </Badge>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* ── Local Model ── */}
      <Card data-testid={`${testIdBase}-local-model`}>
        <CardHeader>
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Cpu className="h-5 w-5" aria-hidden="true" />
            {t('settings.aiProviders.localModel.title')}
          </CardTitle>
          <CardDescription className="text-xs">
            {t('settings.aiProviders.localModel.description')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-1 text-sm">
              <div>
                <span className="text-muted-foreground">
                  {t('settings.aiProviders.localModel.modelId')}:
                </span>{' '}
                <span className="font-medium">
                  onnx-community/gemma-3-1b-it-ONNX
                </span>
              </div>
              {localModelSize > 0 && (
                <div>
                  <span className="text-muted-foreground">
                    {t('settings.aiProviders.localModel.diskSize')}:
                  </span>{' '}
                  <span className="font-medium">
                    {formatBytes(localModelSize)}
                  </span>
                </div>
              )}
            </div>
            <Badge variant={localModelInstalled ? 'default' : 'secondary'}>
              {localModelInstalled
                ? t('settings.aiProviders.localModel.installed')
                : t('settings.aiProviders.localModel.notInstalled')}
            </Badge>
          </div>
          <div className="flex gap-2">
            {localModelInstalled ? (
              <DeleteLocalModelDialog
                open={deleteDialogOpen}
                onOpenChange={setDeleteDialogOpen}
                onConfirm={handleDeleteLocalModel}
                canDelete={!!canDeleteLocalModel}
                deleting={deleting}
                sizeBytes={localModelSize}
                fallbackProvider={fallbackProvider}
                testIdBase={testIdBase}
              />
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={redownloading}
                onClick={handleRedownload}
                data-testid={`${testIdBase}-redownload-btn`}
              >
                {redownloading ? (
                  <>
                    <Loader2
                      className="h-4 w-4 animate-spin mr-1"
                      aria-hidden="true"
                    />
                    {t('settings.aiProviders.localModel.downloading')}
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4 mr-1" aria-hidden="true" />
                    {t('settings.aiProviders.localModel.redownloadButton')}
                  </>
                )}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ── Ollama ── */}
      <Card data-testid={`${testIdBase}-ollama`}>
        <CardHeader>
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Server className="h-5 w-5" aria-hidden="true" />
            {t('settings.aiProviders.ollama.title')}
          </CardTitle>
          <CardDescription className="text-xs">
            {t('settings.aiProviders.ollama.description')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {ollamaRunning ? (
                <CheckCircle2
                  className="h-5 w-5 text-green-600"
                  aria-hidden="true"
                />
              ) : (
                <XCircle
                  className="h-5 w-5 text-muted-foreground"
                  aria-hidden="true"
                />
              )}
              <span className="text-sm">
                {ollamaRunning
                  ? t('settings.aiProviders.ollama.running')
                  : t('settings.aiProviders.ollama.notRunning')}
              </span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={loadOllamaStatus}
              disabled={ollamaChecking}
              data-testid={`${testIdBase}-ollama-refresh`}
            >
              {ollamaChecking ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                t('common.refresh')
              )}
            </Button>
          </div>
          {!ollamaRunning && (
            <p className="text-xs text-muted-foreground">
              <a
                href="https://ollama.com"
                target="_blank"
                rel="noopener noreferrer"
                className="underline"
                data-testid={`${testIdBase}-ollama-help-link`}
              >
                {t('settings.aiProviders.ollama.helpLink')}
              </a>
            </p>
          )}
        </CardContent>
      </Card>

      {/* ── Cloud AI Consent ── */}
      <Card data-testid={`${testIdBase}-consent`}>
        <CardHeader>
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Cloud className="h-5 w-5" aria-hidden="true" />
            {t('settings.aiProviders.consent.title')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <Label htmlFor="cloud-ai-consent" className="flex-1">
              {t('settings.aiProviders.consent.enableLabel')}
            </Label>
            <Switch
              id="cloud-ai-consent"
              checked={cloudConsented}
              onCheckedChange={handleConsentToggle}
              data-testid={`${testIdBase}-consent-toggle`}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            {t('settings.aiProviders.consent.description')}
          </p>
          <AlertDialog
            open={consentDialogOpen}
            onOpenChange={setConsentDialogOpen}
          >
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>
                  {t('settings.aiProviders.consent.title')}
                </AlertDialogTitle>
                <AlertDialogDescription>
                  {t('settings.aiProviders.consent.description')}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>
                  {t('settings.aiProviders.consent.cancel')}
                </AlertDialogCancel>
                <AlertDialogAction
                  onClick={handleConsentConfirm}
                  data-testid={`${testIdBase}-consent-confirm`}
                >
                  {t('settings.aiProviders.consent.confirm')}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </CardContent>
      </Card>

      {/* ── Cloud Provider API Keys ── */}
      <Card data-testid={`${testIdBase}-cloud-providers`}>
        <CardHeader>
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <Cloud className="h-5 w-5" aria-hidden="true" />
            {t('settings.aiProviders.cloud.title')}
          </CardTitle>
          <CardDescription className="text-xs">
            {t('settings.aiProviders.cloud.description')}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {ALL_PROVIDERS.map((provider, idx) => (
            <React.Fragment key={provider}>
              {idx > 0 && <Separator />}
              <ProviderCard
                provider={provider}
                state={providers[provider]}
                onKeyChange={handleKeyChange}
                onToggleShow={handleToggleShow}
                onTestConnection={handleTestConnection}
                onSaveKey={handleSaveKey}
                onDeleteKey={handleDeleteKey}
              />
            </React.Fragment>
          ))}
        </CardContent>
      </Card>

      {/* ── Token Usage ── */}
      <UsageCard
        usage={usage}
        onReset={handleResetUsage}
        testIdBase={testIdBase}
      />
    </div>
  );
};

export default AIProvidersPanel;
