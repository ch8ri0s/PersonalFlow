// SPDX-License-Identifier: EUPL-1.2
/**
 * AIProvidersPanel — the local AI (Ollama) card.
 *
 * Story 91.3 (AD-29): text generation runs only on the user's own Ollama.
 * The panel offers no other choice: the Local SLM / cloud mode selector, the
 * bundled-model download and delete flow, the cloud consent dialog, API-key
 * entry and the token-usage card were removed. Embeddings keep running on
 * the bundled Transformers.js embeddings model regardless.
 *
 * Status state lives in `useAIProvidersPanel`; the body is `OllamaContent`.
 *
 * Story 91.9: "Set up local AI" opens the local AI guide in place of the
 * panel (in-shell view; the panel stays mounted but hidden). A deep link
 * opens it through `localAIGuideRequest`.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Server } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../../ui';
import { useAIProvidersPanel } from './useAIProvidersPanel';
import { OllamaContent } from './AIProvidersPanel.sections';
import { useLocalAIGuideView } from './useLocalAIGuideView';
import type { AIProvidersPanelProps } from './AIProvidersPanel.types';

export type { AIProvidersPanelProps } from './AIProvidersPanel.types';

const AIProvidersPanel: React.FC<AIProvidersPanelProps> = ({
  'data-testid': dataTestId,
  localAIGuideRequest = null,
}) => {
  const { t } = useTranslation();
  const testIdBase = dataTestId || 'ai-providers-panel';
  const { ollamaRunning, ollamaChecking, loadOllamaStatus } =
    useAIProvidersPanel();
  // Back re-reads the card's Ollama flags: they may have changed meanwhile.
  const localAIGuide = useLocalAIGuideView(
    localAIGuideRequest,
    loadOllamaStatus
  );

  return (
    <>
      <div
        className="space-y-6"
        data-testid={testIdBase}
        hidden={localAIGuide.isOpen}
      >
        <Card data-testid={`${testIdBase}-ollama-card`}>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Server className="h-5 w-5" aria-hidden="true" />
              <CardTitle className="text-sm font-medium">
                {t('settings.aiProviders.ollama.title')}
              </CardTitle>
            </div>
            <CardDescription className="text-xs">
              {t('settings.aiProviders.ollama.description')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <OllamaContent
              readOnly={false}
              testIdBase={testIdBase}
              t={t}
              ollamaRunning={ollamaRunning}
              ollamaChecking={ollamaChecking}
              onRefresh={loadOllamaStatus}
            />
            <Button
              ref={localAIGuide.openerRef}
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={localAIGuide.open}
              data-testid={`${testIdBase}-open-local-ai-guide`}
            >
              {t('localAiStatus.setupLink')}
            </Button>
          </CardContent>
        </Card>
      </div>
      {localAIGuide.guide}
    </>
  );
};

export default AIProvidersPanel;
