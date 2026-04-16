// SPDX-License-Identifier: EUPL-1.2
/**
 * AIProvidersPanel - Cloud AI provider configuration, consent, usage tracking,
 * and local model management (Story 29.4)
 */

import React, { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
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
import type {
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
import { ProviderCard } from './ProviderCard';
import { UsageCard } from './UsageCard';

export type { AIProvidersPanelProps } from './AIProvidersPanel.types';
export { formatBytes } from './AIProvidersPanel.types';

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
