// SPDX-License-Identifier: EUPL-1.2
/**
 * Single-provider card for AIProvidersPanel — renders API key input, test
 * connection button, save/delete actions, and connection feedback.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Eye, EyeOff, Loader2, CheckCircle2, XCircle } from 'lucide-react';
import { Badge, Button, Input, Label } from '../../../ui';
import type { ProviderName, ProviderState } from './AIProvidersPanel.types';
import { PROVIDER_LABELS } from './AIProvidersPanel.types';

export interface ProviderCardProps {
  provider: ProviderName;
  state: ProviderState;
  onKeyChange: (provider: ProviderName, key: string) => void;
  onToggleShow: (provider: ProviderName) => void;
  onTestConnection: (provider: ProviderName) => void;
  onSaveKey: (provider: ProviderName) => void;
  onDeleteKey: (provider: ProviderName) => void;
}

export const ProviderCard: React.FC<ProviderCardProps> = ({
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
