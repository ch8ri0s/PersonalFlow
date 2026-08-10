// SPDX-License-Identifier: EUPL-1.2
/**
 * Presentational subparts for AIProvidersPanel.
 * - MODE_OPTIONS: shared option metadata
 * - AIProviderModeSelector: top RadioGroup card
 * - AIProviderSection: per-mode collapsible Card wrapper around section body
 * - CloudConsentDialog: AlertDialog confirming cloud opt-in
 */

import React from 'react';
import { Cpu, Cloud, Server, ChevronDown, ChevronRight } from 'lucide-react';
import type { TFunction } from 'i18next';
import { CLOUD_AI_PROVIDERS_ENABLED } from '../../../../../shared/featureFlags';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  RadioGroupItem,
} from '../../../ui';
import type { AIMode } from './AIProvidersPanel.types';

export interface ModeOption {
  value: AIMode;
  labelKey: string;
  summaryKey: string;
  descriptionKey: string;
  icon: typeof Cpu;
}

const ALL_MODE_OPTIONS: ReadonlyArray<ModeOption> = [
  {
    value: 'local',
    labelKey: 'settings.aiProviders.mode.local.label',
    summaryKey: 'settings.aiProviders.mode.local.summary',
    descriptionKey: 'settings.aiProviders.mode.local.description',
    icon: Cpu,
  },
  {
    value: 'cloud',
    labelKey: 'settings.aiProviders.mode.cloud.label',
    summaryKey: 'settings.aiProviders.mode.cloud.summary',
    descriptionKey: 'settings.aiProviders.mode.cloud.description',
    icon: Cloud,
  },
  {
    value: 'ollama',
    labelKey: 'settings.aiProviders.mode.ollama.label',
    summaryKey: 'settings.aiProviders.mode.ollama.summary',
    descriptionKey: 'settings.aiProviders.mode.ollama.description',
    icon: Server,
  },
];

/**
 * Mode options actually offered to the user. The Cloud option (and everything
 * it leads to: API-key entry, key test, masked key, token usage) is hidden
 * while `CLOUD_AI_PROVIDERS_ENABLED` is false — see src/shared/featureFlags.ts.
 */
export const MODE_OPTIONS: ReadonlyArray<ModeOption> = ALL_MODE_OPTIONS.filter(
  (opt) => CLOUD_AI_PROVIDERS_ENABLED || opt.value !== 'cloud'
);

interface ModeSelectorProps {
  mode: AIMode;
  onModeChange: (value: string) => void;
  testIdBase: string;
  t: TFunction;
}

export const AIProviderModeSelector: React.FC<ModeSelectorProps> = ({
  mode,
  onModeChange,
  testIdBase,
  t,
}) => {
  return (
    <Card data-testid={`${testIdBase}-mode-selector`}>
      <CardHeader>
        <CardTitle className="text-sm font-medium">
          {t('settings.aiProviders.mode.title')}
        </CardTitle>
        <CardDescription className="text-xs">
          {t('settings.aiProviders.mode.description')}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div
          role="radiogroup"
          aria-label={t('settings.aiProviders.mode.title')}
          className={`grid grid-cols-1 gap-3 ${
            MODE_OPTIONS.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'
          }`}
        >
          {MODE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const isSelected = mode === opt.value;
            return (
              <div
                key={opt.value}
                onClick={() => onModeChange(opt.value)}
                className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                  isSelected
                    ? 'border-primary bg-primary/5'
                    : 'border-input hover:bg-muted/50'
                }`}
                data-testid={`${testIdBase}-mode-option-${opt.value}`}
              >
                <RadioGroupItem
                  id={`${testIdBase}-mode-${opt.value}`}
                  value={opt.value}
                  checked={isSelected}
                  data-testid={`${testIdBase}-mode-radio-${opt.value}`}
                />
                <div className="flex-1 space-y-1">
                  <div className="flex items-center gap-2 font-medium text-sm">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {t(opt.labelKey)}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t(opt.summaryKey)}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
};

interface SectionProps {
  option: ModeOption;
  isActive: boolean;
  isExpanded: boolean;
  onToggleInactive: (value: AIMode) => void;
  testIdBase: string;
  t: TFunction;
  children: React.ReactNode;
}

export const AIProviderSection: React.FC<SectionProps> = ({
  option,
  isActive,
  isExpanded,
  onToggleInactive,
  testIdBase,
  t,
  children,
}) => {
  const Icon = option.icon;
  const testId = `${testIdBase}-section-${option.value}`;
  return (
    <Card
      data-testid={testId}
      data-mode-section={option.value}
      data-active={isActive}
    >
      <CardHeader
        className={isActive ? '' : 'cursor-pointer'}
        onClick={isActive ? undefined : () => onToggleInactive(option.value)}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {!isActive &&
              (isExpanded ? (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              ))}
            <Icon className="h-5 w-5" aria-hidden="true" />
            <CardTitle className="text-sm font-medium">
              {t(option.labelKey)}
            </CardTitle>
          </div>
          {!isActive && (
            <Badge variant="secondary" className="text-xs">
              {t('settings.aiProviders.mode.readOnlyBadge')}
            </Badge>
          )}
        </div>
        <CardDescription className="text-xs">
          {isActive ? t(option.descriptionKey) : t(option.summaryKey)}
        </CardDescription>
      </CardHeader>
      {isExpanded && (
        <CardContent>
          {!isActive && (
            <p className="text-xs text-muted-foreground italic mb-3">
              {t('settings.aiProviders.mode.switchToEdit')}
            </p>
          )}
          {children}
        </CardContent>
      )}
    </Card>
  );
};

interface ConsentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  onCancel: () => void;
  testIdBase: string;
  t: TFunction;
}

export const CloudConsentDialog: React.FC<ConsentDialogProps> = ({
  open,
  onOpenChange,
  onConfirm,
  onCancel,
  testIdBase,
  t,
}) => {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('settings.aiProviders.mode.cloudConfirm.title')}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t('settings.aiProviders.mode.cloudConfirm.body')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel
            onClick={onCancel}
            data-testid={`${testIdBase}-cloud-confirm-cancel`}
          >
            {t('settings.aiProviders.mode.cloudConfirm.cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            data-testid={`${testIdBase}-cloud-confirm-confirm`}
          >
            {t('settings.aiProviders.mode.cloudConfirm.confirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
};
