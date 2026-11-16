// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.1: the "Keep private from AI assistants" header control on the
 * contact and company detail pages. A lock icon button opens a popover with
 * a Switch and the always-visible explanation (decision Q1, option A).
 * Turning privacy off saves immediately, no confirmation; a failed save
 * shows a toast (decision Q3, option A).
 */
import React, { useCallback, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Lock, LockOpen } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger, Switch } from '../../ui';
import { cn } from '../../utils/cn';
import { useToast } from '../../hooks/app/useToast';
import {
  useEntitySensitivity,
  type SensitivityEntityKind,
} from '../../hooks/domain/useEntitySensitivity';

export interface EntitySensitivityControlProps {
  entityId: string;
  entityKind: SensitivityEntityKind;
  'data-testid'?: string;
}

const TRIGGER_CLASS =
  'inline-flex h-8 w-8 items-center justify-center rounded-md border border-input bg-background text-sm ' +
  'hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 ' +
  'focus-visible:ring-ring focus-visible:ring-offset-2';

export const EntitySensitivityControl: React.FC<
  EntitySensitivityControlProps
> = ({ entityId, entityKind, 'data-testid': testId }) => {
  const { t } = useTranslation();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const { sensitive, isLoading, isSaving, setSensitive } = useEntitySensitivity(
    entityId,
    entityKind
  );
  const switchId = useId();
  const explanationId = useId();
  const isOn = sensitive === true;

  const handleChange = useCallback(
    async (next: boolean) => {
      const saved = await setSensitive(next);
      if (!saved) toast.error(t('aiPrivacy.saveError'));
    },
    [setSensitive, toast, t]
  );

  const Icon = isOn ? Lock : LockOpen;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className={cn(TRIGGER_CLASS, isOn && 'bg-accent')}
        aria-label={t(
          isOn ? 'aiPrivacy.triggerLabelOn' : 'aiPrivacy.triggerLabelOff'
        )}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-state={isOn ? 'on' : 'off'}
        data-testid={testId ?? 'entity-sensitivity-trigger'}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-4">
        <div
          role="group"
          aria-labelledby={`${switchId}-label`}
          className="space-y-2"
        >
          <div className="flex items-center justify-between gap-3">
            <label
              id={`${switchId}-label`}
              htmlFor={switchId}
              className="text-sm font-medium"
            >
              {t('aiPrivacy.toggleLabel')}
            </label>
            <Switch
              id={switchId}
              checked={isOn}
              disabled={isLoading || isSaving}
              onCheckedChange={(next) => void handleChange(next)}
              aria-label={t('aiPrivacy.toggleLabel')}
              aria-describedby={explanationId}
              data-testid="entity-sensitivity-switch"
            />
          </div>
          <p id={explanationId} className="text-sm text-muted-foreground">
            {t('aiPrivacy.explanation')}
          </p>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {isLoading
              ? t('aiPrivacy.loading')
              : t(isOn ? 'aiPrivacy.stateOn' : 'aiPrivacy.stateOff')}
          </p>
        </div>
      </PopoverContent>
    </Popover>
  );
};
