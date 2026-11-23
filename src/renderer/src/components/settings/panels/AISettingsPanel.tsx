// SPDX-License-Identifier: EUPL-1.2
/**
 * AISettingsPanel — the "AI" settings tab.
 *
 * Shows the AI hardware profile, the installed local model, and
 * deduplication stats. All AI processing surfaces exposed
 * here are local (embedded Transformers.js model); provider selection
 * (Local SLM / Ollama) lives in the "AI Providers" tab.
 *
 * History: this panel used to offer an "OpenAI (API)" provider option with an
 * API-key field writing `ai.openaiApiKey` via useSettings. Nothing ever read
 * that setting (the provider registry reads keys from SecureConfigService),
 * so the field was a decoy and was removed with the local-only release.
 * A "Prompt Management" card was removed for the same reason: it saved
 * `ai_prompts_*` settings no service read, while the real LLM prompts live
 * inline in the service layer.
 */
import { FC, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Cpu } from 'lucide-react';
import HardwareProfileCard from './HardwareProfileCard';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../../ui';
import { aiClient } from '../../../ipc/clients';
import DeduplicationStatsPanel from './DeduplicationStatsPanel';

export interface AISettingsPanelProps {
  'data-testid'?: string;
}

const AISettingsPanel: FC<AISettingsPanelProps> = ({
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
        if (info?.success && info.data?.modelId) {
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

      {/* Deduplication Stats & Thresholds */}
      <DeduplicationStatsPanel dataTestId={dataTestId} />
    </div>
  );
};

export default AISettingsPanel;
