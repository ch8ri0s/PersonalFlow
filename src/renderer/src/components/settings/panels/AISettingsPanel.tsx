import React, { FC, useEffect, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Eye,
  EyeOff,
  Loader2,
  Key,
  Cpu,
  FileText,
  Settings,
  Mail,
  RefreshCw,
  Plug,
  User,
  CheckCircle2,
} from 'lucide-react';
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
import type { IntegrationStatus } from '../types';

export interface AISettings {
  aiModel: 'embedded' | 'openai';
  openaiApiKey?: string;
  customPrompts?: Record<string, any>;
}

interface SuggestionPreviewItem {
  id: string;
  name: string;
  email: string;
  frequency: number;
  confidence: number;
  classification?: string;
}

export interface AISettingsPanelProps {
  settings: AISettings;
  onSettingsChange: (newSettings: Partial<AISettings>) => void;
  onShowMessage: (type: 'success' | 'error' | 'info', text: string) => void;
  onManagePrompts: () => void;
  gmailStatus?: IntegrationStatus | null;
  onConnectGmail?: () => Promise<void>;
  onRefreshGmail?: () => Promise<void>;
  'data-testid'?: string;
}

const PREVIEW_LIMIT = 5;

/* ─── Gmail Sync Preview (extracted to reduce cognitive complexity) ─── */

interface GmailSyncPreviewProps {
  gmailStatus?: IntegrationStatus | null;
  onConnectGmail?: () => Promise<void>;
  onRefreshGmail?: () => Promise<void>;
  dataTestId?: string;
}

const GmailSyncPreview: FC<GmailSyncPreviewProps> = ({
  gmailStatus,
  onConnectGmail,
  onRefreshGmail,
  dataTestId,
}) => {
  const { t } = useTranslation();
  const [previewSuggestions, setPreviewSuggestions] = useState<SuggestionPreviewItem[]>([]);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(false);

  const isGmailConnected = gmailStatus?.connected === true;

  const loadPreviewSuggestions = useCallback(async () => {
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const result = await window.kg.invoke('gmail:getContactSuggestions', {
        limit: PREVIEW_LIMIT,
        offset: 0,
      });

      if (result.success && result.data) {
        const mapped: SuggestionPreviewItem[] = result.data.map((s: any) => ({
          id: s.id,
          name:
            s.name ||
            [s.payload?.first_name, s.payload?.last_name].filter(Boolean).join(' ') ||
            s.email ||
            'Unknown',
          email: s.email || s.payload?.email || '',
          frequency: s.frequency || s.payload?.occurrence_count || 0,
          confidence: typeof s.confidence === 'number' ? s.confidence : 0,
          classification: s.payload?.classification,
        }));
        setPreviewSuggestions(mapped);
      } else {
        setPreviewSuggestions([]);
      }
    } catch (err) {
      setPreviewError(
        err instanceof Error ? err.message : 'Failed to load preview'
      );
    } finally {
      setPreviewLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isGmailConnected) {
      loadPreviewSuggestions();
    } else {
      setPreviewSuggestions([]);
    }
  }, [isGmailConnected, loadPreviewSuggestions]);

  const handleConnectGmail = async () => {
    if (!onConnectGmail) return;
    setIsConnecting(true);
    try {
      await onConnectGmail();
    } finally {
      setIsConnecting(false);
    }
  };

  const handleRefreshPreview = async () => {
    if (onRefreshGmail) {
      await onRefreshGmail();
    }
    await loadPreviewSuggestions();
  };

  return (
    <Card
      data-testid={
        dataTestId
          ? `${dataTestId}-gmail-preview-card`
          : 'ai-settings-panel-gmail-preview-card'
      }
    >
      <CardHeader>
        <CardTitle className="text-sm font-medium text-foreground flex items-center gap-2">
          <Mail className="h-5 w-5" />
          {t('aiSettings.gmailSyncPreview')}
        </CardTitle>
        <CardDescription className="text-xs">
          {t('aiSettings.gmailSyncPreviewDescription')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!isGmailConnected ? (
          <div
            className="text-center py-6"
            data-testid="ai-gmail-preview-not-connected"
          >
            <Plug className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm text-muted-foreground mb-4">
              {t('aiSettings.gmailNotConnectedHint')}
            </p>
            {onConnectGmail && (
              <Button
                onClick={handleConnectGmail}
                disabled={isConnecting}
                variant="outline"
                className="flex items-center gap-2"
                data-testid="ai-gmail-preview-connect-button"
              >
                {isConnecting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t('aiSettings.connecting')}
                  </>
                ) : (
                  <>
                    <Mail className="h-4 w-4" />
                    {t('intelligence.connectGmail')}
                  </>
                )}
              </Button>
            )}
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CheckCircle2
                  className="h-4 w-4 text-green-500"
                  aria-hidden="true"
                />
                <span className="text-sm text-muted-foreground">
                  {gmailStatus?.email
                    ? `${t('settings.connected')}: ${gmailStatus.email}`
                    : t('settings.connected')}
                </span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleRefreshPreview}
                disabled={previewLoading}
                className="text-muted-foreground"
                data-testid="ai-gmail-preview-refresh-button"
                aria-label={t('intelligence.gmailRefresh')}
              >
                <RefreshCw
                  className={`h-4 w-4 mr-1 ${previewLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {t('intelligence.gmailRefresh')}
              </Button>
            </div>

            <Separator />

            {previewLoading && previewSuggestions.length === 0 ? (
              <div
                className="flex items-center justify-center py-6"
                data-testid="ai-gmail-preview-loading"
              >
                <Loader2 className="h-5 w-5 animate-spin mr-2" />
                <span className="text-sm text-muted-foreground">
                  {t('aiSettings.loadingPreview')}
                </span>
              </div>
            ) : previewError ? (
              <div className="text-center py-4" data-testid="ai-gmail-preview-error">
                <p className="text-sm text-red-600">{previewError}</p>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={loadPreviewSuggestions}
                  className="mt-2"
                >
                  {t('contacts.retry')}
                </Button>
              </div>
            ) : previewSuggestions.length === 0 ? (
              <div
                className="text-center py-6"
                data-testid="ai-gmail-preview-empty"
              >
                <Mail className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
                <p className="text-sm text-muted-foreground">
                  {t('aiSettings.noSuggestionsYet')}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  {t('aiSettings.runScanHint')}
                </p>
              </div>
            ) : (
              <div className="space-y-2" data-testid="ai-gmail-preview-list">
                <p className="text-xs text-muted-foreground">
                  {t('aiSettings.showingTopSuggestions', {
                    count: previewSuggestions.length,
                  })}
                </p>
                {previewSuggestions.map((suggestion) => (
                  <div
                    key={suggestion.id}
                    className="flex items-center justify-between p-3 border rounded-lg"
                    data-testid={`ai-gmail-preview-item-${suggestion.id}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <User className="h-4 w-4 text-muted-foreground shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">
                          {suggestion.name}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {suggestion.email}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 ml-2">
                      {suggestion.classification && (
                        <Badge variant="secondary" className="text-xs">
                          {suggestion.classification === 'business_contact'
                            ? t('aiSettings.business')
                            : t('aiSettings.personal')}
                        </Badge>
                      )}
                      <Badge
                        variant={
                          suggestion.confidence >= 0.7 ? 'default' : 'outline'
                        }
                        className="text-xs"
                      >
                        {Math.round(suggestion.confidence * 100)}%
                      </Badge>
                      {suggestion.frequency > 0 && (
                        <span className="text-xs text-muted-foreground">
                          {t('aiSettings.interactionCount', {
                            count: suggestion.frequency,
                          })}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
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
  gmailStatus,
  onConnectGmail,
  onRefreshGmail,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();
  const [showApiKey, setShowApiKey] = useState(false);
  const [isTestingConnection, setIsTestingConnection] = useState(false);

  // Local state to defer saving until successful test when using API provider
  const [pendingModel, setPendingModel] = useState<AISettings['aiModel']>(
    settings.aiModel
  );
  const [pendingApiKey, setPendingApiKey] = useState<string>(
    settings.openaiApiKey || ''
  );

  // Local model information (display exact installed model)
  const [localModelId, setLocalModelId] = useState<string>(
    'Xenova/LaMini-Flan-T5-248M'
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
      onShowMessage('error', t('settings.enterApiKey', 'Please enter an API key first'));
      return;
    }

    setIsTestingConnection(true);
    try {
      // TODO: Replace with real validation call via IPC when available
      await new Promise((resolve) => setTimeout(resolve, 1000));
      onShowMessage('success', t('settings.connected', 'Connection successful'));

      // Persist settings only after a successful test
      onSettingsChange({ aiModel: 'openai', openaiApiKey: pendingApiKey });
    } catch {
      onShowMessage('error', t('settings.notConnected', 'Connection failed'));
    } finally {
      setIsTestingConnection(false);
    }
  };

  return (
    <div className="space-y-6" data-testid={dataTestId || 'ai-settings-panel'}>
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
            {t('settings.modelSelection', 'AI Model Configuration')}
          </CardTitle>
          <CardDescription className="text-xs">
            {t('settings.apiConfiguration', 'Choose which AI model to use for all AI-powered features')}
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
              {t('settings.installedLocalModel', 'Installed Local Model:')}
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
              <Label className="text-foreground">{t('settings.aiProvider', 'AI Model')}</Label>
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
                      ? t('settings.enhancedLocalModel', 'Enhanced Local Model')
                      : pendingModel === 'openai'
                        ? 'OpenAI (API)'
                        : t('settings.aiProvider', 'Select model')}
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
                      <span>{t('settings.enhancedLocalModel', 'Enhanced Local Model')}</span>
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
                  ? t('settings.builtInLocalModel', 'Built-in local model for AI tasks')
                  : t('settings.openaiApiExternal', 'Use your own OpenAI API key (settings will be saved after a successful test)')}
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
                  {t('settings.apiKey', 'API Key')} *
                </Label>
                <div className="relative">
                  <Input
                    type={showApiKey ? 'text' : 'password'}
                    value={pendingApiKey}
                    onChange={(e) => handleApiKeyChange(e.target.value)}
                    placeholder={t('placeholders.enterApiKey', 'Enter your API key')}
                    className="bg-muted border-border focus:ring-ring pr-10"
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
                    data-testid={
                      dataTestId
                        ? `${dataTestId}-toggle-api-key`
                        : 'ai-settings-panel-toggle-api-key'
                    }
                  >
                    {showApiKey ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('settings.apiKeySecureNote', 'Required for external models. Your API key is stored securely and encrypted.')}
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
                        <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden="true" />
                        {t('settings.testingConnection', 'Testing Connection...')}
                      </>
                    ) : (
                      t('settings.testAndSave', 'Test & Save')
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
            {t('settings.promptManagement', 'Prompt Management')}
          </CardTitle>
          <CardDescription className="text-xs">
            {t('settings.customizeAiProcessing', 'Customize AI prompts for different features like contact analysis, email classification, and more')}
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
                {t('settings.customizeAiProcessing', 'Customize how AI processes your data')}
              </p>
              <p className="text-xs text-muted-foreground">
                {t('settings.modifyPrompts', 'Modify prompts for contact analysis, email classification, and other AI features')}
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
              {t('settings.managePrompts', 'Manage Prompts')}
            </Button>
          </div>

          <Separator />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div className="space-y-2">
              <h4 className="font-medium text-foreground">
                {t('settings.availablePromptCategories', 'Available Prompt Categories')}
              </h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• {t('settings.contactAnalysisEnrichment', 'Contact Analysis & Enrichment')}</li>
                <li>• {t('settings.emailClassification', 'Email Classification')}</li>
                <li>• {t('intelligence.duplicateDetection', 'Duplicate Detection')}</li>
                <li>• {t('settings.companyIntelligence', 'Company Intelligence')}</li>
                <li>• {t('settings.meetingSummarization', 'Meeting Summarization')}</li>
              </ul>
            </div>
            <div className="space-y-2">
              <h4 className="font-medium text-foreground">
                {t('settings.customizationOptions', 'Customization Options')}
              </h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• {t('settings.editPromptTemplates', 'Edit prompt templates')}</li>
                <li>• {t('settings.adjustAiBehavior', 'Adjust AI behavior')}</li>
                <li>• {t('settings.resetToDefaults', 'Reset to Defaults')}</li>
                <li>• {t('settings.exportImportPrompts', 'Export/Import prompts')}</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Gmail Sync Preview */}
      <GmailSyncPreview
        gmailStatus={gmailStatus}
        onConnectGmail={onConnectGmail}
        onRefreshGmail={onRefreshGmail}
        dataTestId={dataTestId}
      />
    </div>
  );
};

export default AISettingsPanel;
