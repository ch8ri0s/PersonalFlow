// SPDX-License-Identifier: EUPL-1.2
/**
 * Meeting ID Multi-Selector for N-way merge
 *
 * Displays checkbox-based multi-selection for meeting ID fields
 * allowing users to select multiple meeting IDs to keep on the merged contact.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../lib/utils';
import { Checkbox } from '../../../ui/shadcn/checkbox';
import { Label } from '../../../ui/shadcn/label';
import { Badge } from '../../../ui/shadcn/badge';
import { Button } from '../../../ui/shadcn/button';
import { Video, Star, CheckSquare, Square } from 'lucide-react';
import type { RelationOption } from '../../../../../../specs/004-merge-field-selection/contracts/merge-field-selection.contract';

/**
 * Platform colors for meeting ID badges
 */
const PLATFORM_COLORS: Record<string, string> = {
  google_meet:
    'bg-success-100 text-success-800 dark:bg-success-950/30 dark:text-success-400',
  zoom: 'bg-info-100 text-info-700 dark:bg-info-700/30 dark:text-info-400',
  teams:
    'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400',
  other: 'bg-gray-100 text-gray-800 dark:bg-gray-800/30 dark:text-gray-400',
};

/**
 * Platform display names
 */
const PLATFORM_NAMES: Record<string, string> = {
  google_meet: 'Google Meet',
  zoom: 'Zoom',
  teams: 'Teams',
  other: 'Other',
};

interface MeetingSelectorProps {
  options: RelationOption[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onSelectNone: () => void;
  disabled?: boolean;
}

export const MeetingSelector: React.FC<MeetingSelectorProps> = ({
  options,
  selectedIds,
  onToggle,
  onSelectAll,
  onSelectNone,
  disabled = false,
}) => {
  const { t } = useTranslation();
  const label = t('duplicates.fieldSelection.meetingIds', 'Meeting IDs');

  const selectedCount = selectedIds.length;
  const totalCount = options.length;
  const allSelected = selectedCount === totalCount && totalCount > 0;
  const noneSelected = selectedCount === 0;

  return (
    <div className="space-y-3" data-testid="meeting-selector-panel">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Video className="h-4 w-4 text-muted-foreground" />
          <Label className="text-sm font-medium">{label}</Label>
          <Badge
            variant={selectedCount > 0 ? 'default' : 'secondary'}
            className="text-xs"
          >
            {selectedCount}/{totalCount}{' '}
            {t('duplicates.fieldSelection.selected', 'selected')}
          </Badge>
        </div>

        {/* Bulk actions */}
        {totalCount > 1 && (
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="sm"
              onClick={onSelectAll}
              disabled={disabled || allSelected}
              className="h-7 px-2 text-xs"
              data-testid="meeting-select-all"
            >
              <CheckSquare className="h-3 w-3 mr-1" />
              {t('duplicates.fieldSelection.selectAll', 'All')}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={onSelectNone}
              disabled={disabled || noneSelected}
              className="h-7 px-2 text-xs"
              data-testid="meeting-select-none"
            >
              <Square className="h-3 w-3 mr-1" />
              {t('duplicates.fieldSelection.selectNone', 'None')}
            </Button>
          </div>
        )}
      </div>

      {/* Options */}
      {totalCount > 0 ? (
        <div className="space-y-2">
          {options.map((option) => (
            <MeetingOptionItem
              key={option.entity_id}
              option={option}
              isSelected={selectedIds.includes(option.entity_id)}
              onToggle={() => onToggle(option.entity_id)}
              disabled={disabled}
            />
          ))}
        </div>
      ) : (
        <div className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">
          {t('duplicates.fieldSelection.noMeetingIds', 'No meeting IDs found')}
        </div>
      )}

      {/* Help text */}
      {totalCount > 0 && (
        <p className="text-xs text-muted-foreground">
          {t(
            'duplicates.fieldSelection.meetingHelp',
            'Selected meeting IDs will be kept on the merged contact. Unselected meeting IDs will be deleted.'
          )}
        </p>
      )}
    </div>
  );
};

interface MeetingOptionItemProps {
  option: RelationOption;
  isSelected: boolean;
  onToggle: () => void;
  disabled: boolean;
}

const MeetingOptionItem: React.FC<MeetingOptionItemProps> = ({
  option,
  isSelected,
  onToggle,
  disabled,
}) => {
  const { t } = useTranslation();
  const checkboxId = `meeting-${option.entity_id}`;
  const platform = option.type || 'other';
  const platformColor = PLATFORM_COLORS[platform] || PLATFORM_COLORS.other;
  const platformName = PLATFORM_NAMES[platform] || platform;

  return (
    <div
      className={cn(
        'flex items-center space-x-3 rounded-lg border p-3 transition-colors',
        isSelected
          ? 'border-primary bg-primary/5'
          : 'border-muted hover:border-primary/50 hover:bg-muted/50',
        disabled && 'opacity-50 cursor-not-allowed'
      )}
      data-testid={`meeting-option-${option.entity_id}`}
    >
      <Checkbox
        id={checkboxId}
        checked={isSelected}
        onCheckedChange={onToggle}
        disabled={disabled}
        aria-describedby={`${checkboxId}-desc`}
      />
      <Label
        htmlFor={checkboxId}
        className={cn('flex-1', !disabled && 'cursor-pointer')}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-medium font-mono text-sm">
              {option.value}
            </span>
            {option.is_primary && (
              <Star
                className="h-3 w-3 text-warning-600 fill-warning-600"
                aria-label={t('duplicates.fieldSelection.primary', 'Primary')}
              />
            )}
          </div>
          <div className="flex items-center gap-2">
            <Badge className={cn('text-xs', platformColor)}>
              {platformName}
            </Badge>
          </div>
        </div>
      </Label>
    </div>
  );
};

export default MeetingSelector;
