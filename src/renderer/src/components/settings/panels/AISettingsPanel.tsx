// SPDX-License-Identifier: EUPL-1.2
import React, { FC, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Eye,
  EyeOff,
  Loader2,
  Key,
  Cpu,
  FileText,
  Settings,
  GitMerge,
} from 'lucide-react';
import HardwareProfileCard from './HardwareProfileCard';
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Label,
  Badge,
  Separator,
} from '../../../ui';
import { DEFAULT_DEDUP_CONFIG } from '../../../../../types/deduplicationConfig';

export interface AISettings {
  aiModel: 'embedded' | 'openai';
  openaiApiKey?: string;
  customPrompts?: Record<string, any>;
}

export interface AISettingsPanelProps {
  settings: AISettings;
  onSettingsChange: (newSettings: Partial<AISettings>) => void;
  onShowMessage: (type: 'success' | 'error' | 'info', text: string) => void;
  onManagePrompts: () => void;
  'data-testid'?: string;
}

/* ─── Threshold Bar (visual indicator) ─── */

interface ThresholdBarProps {
  label: string;
  description: string;
  value: number;
  variant: 'success' | 'warning' | 'muted';
  dataTestId?: string;
}

const ThresholdBar: FC<ThresholdBarProps> = ({
  label,
  description,
  value,
  variant,
  dataTestId,
}) => {
  const pct = Math.round(value * 100);
  const colorMap = {
    success: 'bg-success-600',
    warning: 'bg-warning-600',
    muted: 'bg-muted-foreground/40',
  };

  return (
    <div className="space-y-1" data-testid={dataTestId}>
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-foreground">{label}</span>
        <Badge variant="outline" className="text-xs">
          {pct}%
        </Badge>
      </div>
      <div className="h-2 rounded-full bg-muted overflow-hidden">
        <div
          className={`h-full rounded-full ${colorMap[variant]}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">{description}</p>
    </div>
  );
};

/* ─── Weight Row ─── */

interface WeightRowProps {
  label: string;
  value: number;
}

const WeightRow: FC<WeightRowProps> = ({ label, value }) => {
  const pct = Math.round(value * 100);
  return (
    <div className="flex items-center justify-between py-1">
      <span className="text-sm text-muted-foreground">{label}</span>
      <div className="flex items-center gap-2">
        <div className="w-16 h-1.5 rounded-full bg-muted overflow-hidden">
          <div
            className="h-full rounded-full bg-primary/60"
            style={{ width: `${pct}%` }}
          />
        </div>
        <span className="text-xs font-medium text-foreground w-8 text-right">
          {pct}%
        </span>
      </div>
    </div>
  );
};

/* ─── Deduplication Stats Panel (extracted to reduce cognitive complexity) ─── */

interface DeduplicationStatsPanelProps {
  dataTestId?: string;
}

const DeduplicationStatsPanel: FC<DeduplicationStatsPanelProps> = ({
  dataTestId,
}) => {
  const { t } = useTranslation();

  const config = DEFAULT_DEDUP_CONFIG;
  const { thresholds, contactWeights, companyWeights, similarity, embedding } =
    config;

  return (
    <Card
      data-testid={
        dataTestId
          ? `${dataTestId}-dedup-stats-card`
          : 'ai-settings-panel-dedup-stats-card'
      }
    >
      <CardHeader>
        <CardTitle className="text-sm font-medium text-foreground flex items-center gap-2">
          <GitMerge className="h-5 w-5" aria-hidden="true" />
          {t('aiSettings.deduplicationStats')}
        </CardTitle>
        <CardDescription className="text-xs">
          {t('aiSettings.deduplicationStatsDescription')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Thresholds */}
        <div className="space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('aiSettings.thresholds')}
          </h4>
          <ThresholdBar
            label={t('aiSettings.autoMergeThreshold')}
            description={t('aiSettings.autoMergeDescription')}
            value={thresholds.autoMerge}
            variant="success"
            dataTestId="dedup-threshold-auto-merge"
          />
          <ThresholdBar
            label={t('aiSettings.reviewThreshold')}
            description={t('aiSettings.reviewThresholdDescription')}
            value={thresholds.reviewThreshold}
            variant="warning"
            dataTestId="dedup-threshold-review"
          />
          <ThresholdBar
            label={t('aiSettings.noMatchThreshold')}
            description={t('aiSettings.noMatchDescription')}
            value={thresholds.noMatch}
            variant="muted"
            dataTestId="dedup-threshold-no-match"
          />
        </div>

        <Separator />

        {/* Field Weights */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Contact Weights */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('aiSettings.contactWeights')}
            </h4>
            <WeightRow
              label={t('aiSettings.weightEmail')}
              value={contactWeights.email}
            />
            <WeightRow
              label={t('aiSettings.weightPhone')}
              value={contactWeights.phone}
            />
            <WeightRow
              label={t('aiSettings.weightFullName')}
              value={contactWeights.fullName}
            />
            <WeightRow
              label={t('aiSettings.weightCompany')}
              value={contactWeights.company}
            />
            <WeightRow
              label={t('aiSettings.weightAddress')}
              value={contactWeights.address}
            />
          </div>

          {/* Company Weights */}
          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('aiSettings.companyWeights')}
            </h4>
            <WeightRow
              label={t('aiSettings.weightUid')}
              value={companyWeights.uid}
            />
            <WeightRow
              label={t('aiSettings.weightDomain')}
              value={companyWeights.domain}
            />
            <WeightRow
              label={t('aiSettings.weightName')}
              value={companyWeights.name}
            />
            <WeightRow
              label={t('aiSettings.weightAddress')}
              value={companyWeights.address}
            />
            <WeightRow
              label={t('aiSettings.weightPhone')}
              value={companyWeights.phone}
            />
          </div>
        </div>

        <Separator />

        {/* Pipeline Configuration */}
        <div className="space-y-3">
          <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t('aiSettings.pipelineConfig')}
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="flex items-center justify-between p-2 rounded-md bg-muted/50">
              <span className="text-xs text-muted-foreground">
                {t('aiSettings.nameAlgorithm')}
              </span>
              <Badge variant="secondary" className="text-xs">
                {similarity.nameAlgorithm.replace(/_/g, '-')}
              </Badge>
            </div>
            <div className="flex items-center justify-between p-2 rounded-md bg-muted/50">
              <span className="text-xs text-muted-foreground">
                {t('aiSettings.phoneticMatching')}
              </span>
              <Badge
                variant={similarity.usePhoneticMatching ? 'default' : 'outline'}
                className="text-xs"
              >
                {similarity.usePhoneticMatching
                  ? t('aiSettings.enabled')
                  : t('aiSettings.disabled')}
              </Badge>
            </div>
            <div className="flex items-center justify-between p-2 rounded-md bg-muted/50">
              <span className="text-xs text-muted-foreground">
                {t('aiSettings.embeddingModel')}
              </span>
              <Badge variant="secondary" className="text-xs">
                {embedding.model}
              </Badge>
            </div>
            <div className="flex items-center justify-between p-2 rounded-md bg-muted/50">
              <span className="text-xs text-muted-foreground">
                {t('aiSettings.embeddingSimilarity')}
              </span>
              <Badge variant="outline" className="text-xs">
                {embedding.similarityThreshold}
              </Badge>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

/* ─── Main Panel ─── */

const AISettingsPanel: FC<AISettingsPanelProps> = ({
  settings,
  onSettingsChange,
  onShowMessage,
  onManagePrompts,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  const [showApiKey, setShowApiKey] = useState(false);
  const [isTestingConnection, _setIsTestingConnection] = useState(false);

  // Local state to defer saving until successful test when using API provider
  const [pendingModel, setPendingModel] = useState<AISettings['aiModel']>(
    settings.aiModel
  );
  const [pendingApiKey, setPendingApiKey] = useState<string>(
    settings.openaiApiKey || ''
  );

  // Local model information (display exact installed model)
  const [localModelId, setLocalModelId] = useState<string>(
    'onnx-community/gemma-3-1b-it-ONNX'
  );

  useEffect(() => {
    // Attempt to fetch local model info if handler exists; ignore failures
    (async () => {
      try {
        // @ts-ignore - safe invoke wrapper exists in preload
        const info = await window.kg.invoke('ai:getLocalModelInfo');
        if (info && info.success && info.data?.modelId) {
          setLocalModelId(info.data.modelId);
        }
      } catch {
        // No-op: fallback to default shown value
      }
    })();
  }, []);

  const handleAiModelChange = (value: string) => {
    const aiModel = value as 'embedded' | 'openai';
    setPendingModel(aiModel);
    // Save immediately only for embedded/local model
    if (aiModel === 'embedded') {
      onSettingsChange({ aiModel: 'embedded' });
    }
  };

  const handleApiKeyChange = (value: string) => {
    setPendingApiKey(value);
  };

  const testOpenAIConnection = async () => {
    if (!pendingApiKey) {
      onShowMessage('error', t('settings.enterApiKey'));
      return;
    }

    // Save API key without fake validation
    // Real validation would require an IPC call to test the key server-side
    onSettingsChange({ aiModel: 'openai', openaiApiKey: pendingApiKey });
    onShowMessage('success', t('settings.apiKeySaved'));
  };

  return (
    <div className="space-y-6" data-testid={dataTestId || 'ai-settings-panel'}>
      {/* AI Hardware Profile (Story 23.0) */}
      <HardwareProfileCard dataTestId={dataTestId} />

      <Card
        data-testid={
          dataTestId
            ? `${dataTestId}-model-card`
            : 'ai-settings-panel-model-card'
        }
      >
        <CardHeader
          data-testid={
            dataTestId
              ? `${dataTestId}-model-header`
              : 'ai-settings-panel-model-header'
          }
        >
          <CardTitle className="text-sm font-medium text-foreground">
            {t('settings.modelSelection')}
          </CardTitle>
          <CardDescription className="text-xs">
            {t('settings.apiConfiguration')}
          </CardDescription>
        </CardHeader>
        <CardContent
          className="space-y-6"
          data-testid={
            dataTestId
              ? `${dataTestId}-model-content`
              : 'ai-settings-panel-model-content'
          }
        >
          {/* Local model status */}
          <div
            className="flex items-center gap-2 text-sm text-muted-foreground"
            data-testid={
              dataTestId
                ? `${dataTestId}-local-model-status`
                : 'ai-settings-panel-local-model-status'
            }
          >
            <Cpu className="h-4 w-4" aria-hidden="true" />
            <span>
              {t('settings.installedLocalModel')}
              <span className="ml-1 font-medium text-foreground">
                {localModelId}
              </span>
            </span>
          </div>

          {/* AI Model Selection */}
          <div
            className="space-y-4"
            data-testid={
              dataTestId
                ? `${dataTestId}-model-selection`
                : 'ai-settings-panel-model-selection'
            }
          >
            <div className="space-y-2">
              <Label className="text-foreground">
                {t('settings.aiProvider')}
              </Label>
              <Select value={pendingModel} onValueChange={handleAiModelChange}>
                <SelectTrigger
                  data-testid={
                    dataTestId
                      ? `${dataTestId}-model-select-trigger`
                      : 'ai-settings-panel-model-select-trigger'
                  }
                >
                  <SelectValue>
                    {pendingModel === 'embedded'
                      ? t('settings.enhancedLocalModel')
                      : pendingModel === 'openai'
                        ? 'OpenAI (API)'
                        : t('settings.aiProvider')}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent
                  data-testid={
                    dataTestId
                      ? `${dataTestId}-model-select-content`
                      : 'ai-settings-panel-model-select-content'
                  }
                >
                  <SelectItem
                    value="embedded"
                    data-testid={
                      dataTestId
                        ? `${dataTestId}-model-embedded`
                        : 'ai-settings-panel-model-embedded'
                    }
                  >
                    <div className="flex items-center gap-2">
                      <span>{t('settings.enhancedLocalModel')}</span>
                      <Badge variant="default">embedded</Badge>
                    </div>
                  </SelectItem>
                  <SelectItem
                    value="openai"
                    data-testid={
                      dataTestId
                        ? `${dataTestId}-model-openai`
                        : 'ai-settings-panel-model-openai'
                    }
                  >
                    <div className="flex items-center gap-2">
                      <span>OpenAI (API)</span>
                      <Badge variant="secondary">external</Badge>
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
              <p className="text-sm text-muted-foreground">
                {pendingModel === 'embedded'
                  ? t('settings.builtInLocalModel')
                  : t('settings.openaiApiExternal')}
              </p>
            </div>

            {pendingModel === 'openai' && (
              <div
                className="space-y-2"
                data-testid={
                  dataTestId
                    ? `${dataTestId}-api-key-section`
                    : 'ai-settings-panel-api-key-section'
                }
              >
                <Label className="text-foreground flex items-center gap-2">
                  <Key className="h-4 w-4" aria-hidden="true" />
                  {t('settings.apiKey')} *
                </Label>
                <div className="relative">
                  <Input
                    type={showApiKey ? 'text' : 'password'}
                    value={pendingApiKey}
                    onChange={(e) => handleApiKeyChange(e.target.value)}
                    placeholder={t('placeholders.enterApiKey')}
                    className="bg-transparent border-transparent focus:bg-[var(--surface-subtle)] pr-10"
                    data-testid={
                      dataTestId
                        ? `${dataTestId}-api-key-input`
                        : 'ai-settings-panel-api-key-input'
                    }
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="absolute right-0 top-0 h-full px-3 py-2"
                    onClick={() => setShowApiKey(!showApiKey)}
                    aria-label={
                      showApiKey
                        ? t('settings.hideApiKey')
                        : t('settings.showApiKey')
                    }
                    data-testid={
                      dataTestId
                        ? `${dataTestId}-toggle-api-key`
                        : 'ai-settings-panel-toggle-api-key'
                    }
                  >
                    {showApiKey ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('settings.apiKeySecureNote')}
                </p>
                <div className="flex justify-end pt-2">
                  <Button
                    variant="outline"
                    onClick={testOpenAIConnection}
                    disabled={isTestingConnection}
                    data-testid={
                      dataTestId
                        ? `${dataTestId}-test-connection`
                        : 'ai-settings-panel-test-connection'
                    }
                  >
                    {isTestingConnection ? (
                      <>
                        <Loader2
                          className="h-4 w-4 animate-spin mr-2"
                          aria-hidden="true"
                        />
                        {t('settings.testingConnection')}
                      </>
                    ) : (
                      t('settings.testAndSave')
                    )}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Prompt Management Section */}
      <Card
        data-testid={
          dataTestId
            ? `${dataTestId}-prompt-card`
            : 'ai-settings-panel-prompt-card'
        }
      >
        <CardHeader
          data-testid={
            dataTestId
              ? `${dataTestId}-prompt-header`
              : 'ai-settings-panel-prompt-header'
          }
        >
          <CardTitle className="text-sm font-medium text-foreground flex items-center gap-2">
            <FileText className="h-5 w-5" aria-hidden="true" />
            {t('settings.promptManagement')}
          </CardTitle>
          <CardDescription className="text-xs">
            {t('settings.customizeAiProcessing')}
          </CardDescription>
        </CardHeader>
        <CardContent
          className="space-y-4"
          data-testid={
            dataTestId
              ? `${dataTestId}-prompt-content`
              : 'ai-settings-panel-prompt-content'
          }
        >
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-sm text-foreground">
                {t('settings.customizeAiProcessing')}
              </p>
              <p className="text-xs text-muted-foreground">
                {t('settings.modifyPrompts')}
              </p>
            </div>
            <Button
              onClick={onManagePrompts}
              variant="outline"
              className="flex items-center gap-2"
              data-testid={
                dataTestId
                  ? `${dataTestId}-manage-prompts`
                  : 'ai-settings-panel-manage-prompts'
              }
            >
              <Settings className="h-4 w-4" aria-hidden="true" />
              {t('settings.managePrompts')}
            </Button>
          </div>

          <Separator />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div className="space-y-2">
              <h4 className="font-medium text-foreground">
                {t('settings.availablePromptCategories')}
              </h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• {t('settings.contactAnalysisEnrichment')}</li>
                <li>• {t('settings.emailClassification')}</li>
                <li>• {t('intelligence.duplicateDetection')}</li>
                <li>• {t('settings.companyIntelligence')}</li>
                <li>• {t('settings.meetingSummarization')}</li>
              </ul>
            </div>
            <div className="space-y-2">
              <h4 className="font-medium text-foreground">
                {t('settings.customizationOptions')}
              </h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• {t('settings.editPromptTemplates')}</li>
                <li>• {t('settings.adjustAiBehavior')}</li>
                <li>• {t('settings.resetToDefaults')}</li>
                <li>• {t('settings.exportImportPrompts')}</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Deduplication Stats & Thresholds */}
      <DeduplicationStatsPanel dataTestId={dataTestId} />
    </div>
  );
};

export default AISettingsPanel;
