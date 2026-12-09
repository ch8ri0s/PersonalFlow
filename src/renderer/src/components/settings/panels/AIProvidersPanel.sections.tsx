// SPDX-License-Identifier: EUPL-1.2
/**
 * Presentational body of AIProvidersPanel: the Ollama status row.
 */

import React from 'react';
import { Loader2, CheckCircle2, XCircle } from 'lucide-react';
import type { TFunction } from 'i18next';
import { Button } from '../../../ui';

export interface OllamaContentProps {
  readOnly: boolean;
  testIdBase: string;
  t: TFunction;
  ollamaRunning: boolean;
  ollamaChecking: boolean;
  onRefresh: () => void;
}

export const OllamaContent: React.FC<OllamaContentProps> = ({
  readOnly,
  testIdBase,
  t,
  ollamaRunning,
  ollamaChecking,
  onRefresh,
}) => (
  <div className="space-y-3">
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-2">
        {ollamaRunning ? (
          <CheckCircle2 className="h-5 w-5 text-green-600" aria-hidden="true" />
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
      {!readOnly && (
        <Button
          variant="ghost"
          size="sm"
          onClick={onRefresh}
          disabled={ollamaChecking}
          data-testid={`${testIdBase}-ollama-refresh`}
        >
          {ollamaChecking ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            t('common.refresh')
          )}
        </Button>
      )}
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
  </div>
);
