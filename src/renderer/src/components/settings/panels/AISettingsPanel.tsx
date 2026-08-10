// SPDX-License-Identifier: EUPL-1.2
/**
 * AISettingsPanel — the "AI" settings tab.
 *
 * Shows the AI hardware profile, the installed local model, prompt
 * management, and deduplication stats. All AI processing surfaces exposed
 * here are local (embedded Transformers.js model); provider selection
 * (Local SLM / Ollama) lives in the "AI Providers" tab.
 *
 * History: this panel used to offer an "OpenAI (API)" provider option with an
 * API-key field writing `ai.openaiApiKey` via useSettings. Nothing ever read
 * that setting (the provider registry reads keys from SecureConfigService),
 * so the field was a decoy and was removed with the local-only release.
 */
import { FC, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Cpu, FileText, Settings } from 'lucide-react';
import HardwareProfileCard from './HardwareProfileCard';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Separator,
} from '../../../ui';
import { aiClient } from '../../../ipc/clients';
import DeduplicationStatsPanel from './DeduplicationStatsPanel';

export interface AISettings {
  customPrompts?: Record<string, any>;
}

export interface AISettingsPanelProps {
  onManagePrompts: () => void;
  'data-testid'?: string;
}

const AISettingsPanel: FC<AISettingsPanelProps> = ({
  onManagePrompts,
  'data-testid': dataTestId,
}) => {
  const { t } = useTranslation();

  // Local model information (display exact installed model)
  const [localModelId, setLocalModelId] = useState<string>(
    'onnx-community/gemma-3-1b-it-ONNX'
  );

  useEffect(() => {
    // Attempt to fetch local model info if handler exists; ignore failures
    (async () => {
      try {
        const info = (await aiClient.getLocalModelInfo()) as any;
        if (info && info.success && info.data?.modelId) {
          setLocalModelId(info.data.modelId);
        }
      } catch {
        // No-op: fallback to default shown value
      }
    })();
  }, []);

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
            {t('settings.builtInLocalModel')}
          </CardDescription>
        </CardHeader>
        <CardContent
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
