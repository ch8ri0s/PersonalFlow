// SPDX-License-Identifier: EUPL-1.2
/**
 * Token usage summary card for AIProvidersPanel — shows prompt/completion
 * token totals per cloud provider with a reset action.
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '../../../ui';
import type { TokenUsage } from './AIProvidersPanel.types';
import { ALL_PROVIDERS, PROVIDER_LABELS } from './AIProvidersPanel.types';

export interface UsageCardProps {
  usage: TokenUsage;
  onReset: () => void;
  testIdBase: string;
}

export const UsageCard: React.FC<UsageCardProps> = ({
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
