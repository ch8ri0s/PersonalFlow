// SPDX-License-Identifier: EUPL-1.2
/**
 * AIProvidersPanel — Settings → Local AI (Story 91.10; tab id `aiProviders`).
 *
 * One local AI section (AD-29): the status in one sentence (shared
 * `localAIStatusSentence`), the model in use, the model picker and the
 * "Set up local AI" guide link. In `os_unsupported` / `below_memory_floor`
 * (the guide's `STATEMENT_STATES`) the statement replaces the model line,
 * picker and link (UX-DR48). With no status yet only the title shows.
 *
 * The status comes from `useLocalAIStatus` (change events; the main process
 * is the only poller); the choices are re-read on mount, on a status change
 * and on Back from the guide. Focus never moves on a status change.
 *
 * Story 91.9: "Set up local AI" opens the local AI guide in place of the
 * panel (in-shell view; the panel stays mounted but hidden). A deep link
 * opens it through `localAIGuideRequest`.
 */

import React, { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Server } from 'lucide-react';
import { Button, Card, CardContent, CardHeader, CardTitle } from '../../../ui';
import { useLocalAIStatus } from '../../../hooks/ai/useLocalAIStatus';
import { useLocalModelChoices } from '../../../hooks/ai/useLocalModelChoices';
import { localAIStatusSentence } from '../../ai/LocalAIStatusNotice';
import { STATEMENT_STATES } from '../../ai/localAIGuide/localAIGuideRows';
import { LocalModelPicker } from './LocalModelPicker';
import { useLocalAIGuideView } from './useLocalAIGuideView';
import type { AIProvidersPanelProps } from './AIProvidersPanel.types';

export type { AIProvidersPanelProps } from './AIProvidersPanel.types';

const AIProvidersPanel: React.FC<AIProvidersPanelProps> = ({
  'data-testid': dataTestId,
  localAIGuideRequest = null,
}) => {
  const { t } = useTranslation();
  const testIdBase = dataTestId || 'ai-providers-panel';
  const { status, applyStatus } = useLocalAIStatus();
  const models = useLocalModelChoices({ status, applyStatus });
  const { reload, select } = models;
  // Back re-reads the choices: the guide may have changed the model.
  const onGuideClose = useCallback(() => {
    void reload();
  }, [reload]);
  const localAIGuide = useLocalAIGuideView(localAIGuideRequest, onGuideClose);
  const onSelect = useCallback(
    (model: string) => {
      void select(model);
    },
    [select]
  );

  const sentence = status ? localAIStatusSentence(status) : null;
  const isStatement = !!status && STATEMENT_STATES.has(status.state);

  return (
    <>
      <div
        className="space-y-6"
        data-testid={testIdBase}
        hidden={localAIGuide.isOpen}
      >
        <Card data-testid={`${testIdBase}-local-ai`} data-state={status?.state}>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Server className="h-5 w-5" aria-hidden="true" />
              <CardTitle className="text-sm font-medium">
                {t('settings.aiProviders.localAi.title')}
              </CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <p
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className={sentence ? 'text-sm' : 'sr-only'}
              data-testid={`${testIdBase}-status`}
            >
              {sentence ? t(sentence.key, sentence.values) : null}
            </p>
            {status && !isStatement && (
              <>
                <p
                  className="text-xs text-muted-foreground"
                  data-testid={`${testIdBase}-model-in-use`}
                >
                  {t('settings.aiProviders.localAi.modelInUse', {
                    model: status.model,
                  })}
                </p>
                <LocalModelPicker
                  options={models.options}
                  selected={models.selected}
                  pending={models.pending}
                  onSelect={onSelect}
                  testIdBase={testIdBase}
                />
                <Button
                  ref={localAIGuide.openerRef}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={localAIGuide.open}
                  data-testid={`${testIdBase}-open-local-ai-guide`}
                >
                  {t('localAiStatus.setupLink')}
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>
      {localAIGuide.guide}
    </>
  );
};

export default AIProvidersPanel;
