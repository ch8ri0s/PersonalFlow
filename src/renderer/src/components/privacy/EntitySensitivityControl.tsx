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
import { Lock, LockOpen, ShieldQuestion } from 'lucide-react';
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
  // First load failed: the flag is unknown — never present it as "visible".
  const isUnknown = sensitive === null && !isLoading;

  const handleChange = useCallback(
    async (next: boolean) => {
      const saved = await setSensitive(next);
      if (!saved) toast.error(t('aiPrivacy.saveError'));
    },
    [setSensitive, toast, t]
  );

  let Icon = isOn ? Lock : LockOpen;
  let triggerLabel = isOn
    ? 'aiPrivacy.triggerLabelOn'
    : 'aiPrivacy.triggerLabelOff';
  let stateText = isOn ? 'aiPrivacy.stateOn' : 'aiPrivacy.stateOff';
  if (isUnknown) {
    Icon = ShieldQuestion;
    triggerLabel = 'aiPrivacy.loadError';
    stateText = 'aiPrivacy.loadError';
  } else if (isLoading) {
    stateText = 'aiPrivacy.loading';
  }
  let dataState = isOn ? 'on' : 'off';
  if (isUnknown) dataState = 'unknown';

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {/* The in-house PopoverTrigger manages no ARIA state, so the
          disclosure state is set here; the content is a labelled group,
          not a dialog, so no aria-haspopup. */}
      <PopoverTrigger
        className={cn(TRIGGER_CLASS, isOn && 'bg-accent')}
        aria-label={t(triggerLabel)}
        aria-expanded={open}
        data-state={dataState}
        data-testid={testId ?? 'entity-sensitivity-trigger'}
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-4">
        <fieldset
          aria-labelledby={`${switchId}-label`}
          className="min-w-0 space-y-2"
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
              disabled={isLoading || isSaving || isUnknown}
              onCheckedChange={(next) => void handleChange(next)}
              aria-describedby={explanationId}
              data-testid="entity-sensitivity-switch"
            />
          </div>
          <p id={explanationId} className="text-sm text-muted-foreground">
            {t('aiPrivacy.explanation')}
          </p>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {t(stateText)}
          </p>
        </fieldset>
      </PopoverContent>
    </Popover>
  );
};
