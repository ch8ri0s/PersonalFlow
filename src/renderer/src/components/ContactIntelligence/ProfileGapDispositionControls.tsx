// SPDX-License-Identifier: EUPL-1.2
/**
 * ProfileGapDispositionControls — Story 49.4. The icon-only Dismiss button and
 * Snooze menu (7, 30 or 90 days) of one Profile Gaps item. Both are plain
 * buttons, so they are in the tab order; the menu is keyboard-operable.
 */
import React from 'react';
import { AlarmClock, EyeOff } from 'lucide-react';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '../../ui';
import { useTranslation } from 'react-i18next';
import type { GapType } from '../../ipc/operations/intelligenceOperations';
import { SNOOZE_DAY_OPTIONS } from './hooks/useGapDispositions';

export interface GapDispositionHandlers {
  onDismiss: (gapType: GapType) => void;
  onSnooze: (gapType: GapType, days: number) => void;
  /** The gap whose write is in flight; every gap's controls wait for it. */
  pendingGap: GapType | null;
}

interface ProfileGapDispositionControlsProps extends GapDispositionHandlers {
  gapType: GapType;
  /** Lets the panel keep focus in the list when this item unmounts. */
  onControlFocus: (gapType: GapType) => void;
}

export const ProfileGapDispositionControls: React.FC<
  ProfileGapDispositionControlsProps
> = ({ gapType, onDismiss, onSnooze, pendingGap, onControlFocus }) => {
  const { t } = useTranslation();
  const gap = t(`gaps.${gapType}.label`);
  const disabled = pendingGap !== null;

  return (
    <div className="flex items-center gap-1">
      <Button
        type="button"
        size="sm"
        variant="ghost"
        disabled={disabled}
        onClick={() => onDismiss(gapType)}
        onFocus={() => onControlFocus(gapType)}
        aria-label={t('gaps.disposition.dismiss', { gap })}
        title={t('gaps.disposition.dismiss', { gap })}
        data-testid={`profile-gap-${gapType}-dismiss`}
      >
        <EyeOff className="h-4 w-4" aria-hidden="true" />
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={disabled}
            onFocus={() => onControlFocus(gapType)}
            aria-label={t('gaps.disposition.snooze', { gap })}
            title={t('gaps.disposition.snooze', { gap })}
            data-testid={`profile-gap-${gapType}-snooze`}
          >
            <AlarmClock className="h-4 w-4" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>
            {t('gaps.disposition.snoozeMenuLabel')}
          </DropdownMenuLabel>
          {SNOOZE_DAY_OPTIONS.map((days) => (
            <DropdownMenuItem
              key={days}
              onSelect={() => onSnooze(gapType, days)}
              data-testid={`profile-gap-${gapType}-snooze-${days}`}
            >
              {t('gaps.disposition.snoozeDays', { count: days })}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};
