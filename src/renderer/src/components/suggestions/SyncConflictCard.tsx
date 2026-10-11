// SPDX-License-Identifier: EUPL-1.2
/**
 * SyncConflictCard -- a typed Review Inbox card for a `sync_conflicts` row
 * (Story 53.2, AC4). Renders base/local/remote per field with per-field
 * accept/reject controls, following the existing DuplicateManagement /
 * diff-modal card conventions. Lives alongside `SuggestionCard` in the same
 * inbox surface -- NOT a new bespoke inbox (UX-DR7).
 */
import * as React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from '../../ui/shadcn/card';
import { Button } from '../../ui/shadcn/button';
import { Badge } from '../../ui/shadcn/badge';
import { cn } from '../../lib/utils';
import type {
  SyncConflictFieldChoice,
  SyncConflictRecord,
} from '../../ipc/operations/syncConflictOperations';

export interface SyncConflictCardProps {
  conflict: SyncConflictRecord;
  onResolve: (
    conflictId: string,
    perFieldChoices: Record<string, SyncConflictFieldChoice>
  ) => Promise<boolean>;
  isResolving?: boolean;
  className?: string;
}

/** Union of field names across base/local/remote payloads, minus the identity key. */
function collectFieldNames(conflict: SyncConflictRecord): string[] {
  const names = new Set<string>();
  for (const payload of [
    conflict.basePayload,
    conflict.localPayload,
    conflict.remotePayload,
  ]) {
    if (!payload) continue;
    for (const key of Object.keys(payload)) {
      if (key === 'ident') continue;
      names.add(key);
    }
  }
  return Array.from(names).sort((a, b) => a.localeCompare(b));
}

function displayValue(value: unknown, emptyLabel: string): string {
  if (value === undefined || value === null || value === '') return emptyLabel;
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  // Objects/arrays: explicit JSON rather than the '[object Object]' default (S6551).
  return JSON.stringify(value);
}

interface FieldRowProps {
  field: string;
  conflict: SyncConflictRecord;
  choice: SyncConflictFieldChoice | undefined;
  onChoose: (field: string, choice: SyncConflictFieldChoice) => void;
}

const FieldRow = ({ field, conflict, choice, onChoose }: FieldRowProps) => {
  const { t } = useTranslation();
  const emptyLabel = t('syncConflicts.emptyValue');
  const baseValue = conflict.basePayload
    ? displayValue(conflict.basePayload[field], emptyLabel)
    : null;
  const localValue = displayValue(conflict.localPayload[field], emptyLabel);
  const remoteValue = displayValue(conflict.remotePayload[field], emptyLabel);

  return (
    <fieldset
      className="grid gap-2 py-2 border-b last:border-b-0 min-w-0"
      aria-label={t('syncConflicts.fieldChoiceAriaLabel', { field })}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium">{field}</span>
        {baseValue !== null && (
          <span className="text-xs text-muted-foreground">
            {t('syncConflicts.baseValue')}: {baseValue}
          </span>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Button
          type="button"
          variant={choice === 'local' ? 'default' : 'outline'}
          size="sm"
          className="justify-start h-auto py-2 text-left whitespace-normal"
          aria-pressed={choice === 'local'}
          onClick={() => onChoose(field, 'local')}
        >
          <span className="flex flex-col items-start">
            <span className="text-xs text-muted-foreground">
              {choice === 'local' ? '✓ ' : ''}
              {t('syncConflicts.localValue')}
            </span>
            <span>{localValue}</span>
          </span>
        </Button>
        <Button
          type="button"
          variant={choice === 'remote' ? 'default' : 'outline'}
          size="sm"
          className="justify-start h-auto py-2 text-left whitespace-normal"
          aria-pressed={choice === 'remote'}
          onClick={() => onChoose(field, 'remote')}
        >
          <span className="flex flex-col items-start">
            <span className="text-xs text-muted-foreground">
              {choice === 'remote' ? '✓ ' : ''}
              {t('syncConflicts.remoteValue', { source: conflict.source })}
            </span>
            <span>{remoteValue}</span>
          </span>
        </Button>
      </div>
    </fieldset>
  );
};

export const SyncConflictCard = ({
  conflict,
  onResolve,
  isResolving = false,
  className,
}: SyncConflictCardProps) => {
  const { t } = useTranslation();
  const fields = React.useMemo(() => collectFieldNames(conflict), [conflict]);
  const [choices, setChoices] = React.useState<
    Record<string, SyncConflictFieldChoice>
  >({});

  const onChoose = React.useCallback(
    (field: string, choice: SyncConflictFieldChoice) => {
      setChoices((prev) => ({ ...prev, [field]: choice }));
    },
    []
  );

  const hasChoice = Object.keys(choices).length > 0;

  const handleApply = async () => {
    if (!hasChoice) return;
    await onResolve(conflict.id, choices);
  };

  return (
    <Card
      data-testid="sync-conflict-card"
      className={cn('transition-all', className)}
      aria-label={t('syncConflicts.cardAriaLabel', { source: conflict.source })}
    >
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs">
              {t('syncConflicts.sourceLabel')}: {conflict.source}
            </Badge>
            <span className="text-sm text-muted-foreground">
              {conflict.ident}
            </span>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pb-2">
        {fields.map((field) => (
          <FieldRow
            key={field}
            field={field}
            conflict={conflict}
            choice={choices[field]}
            onChoose={onChoose}
          />
        ))}
      </CardContent>

      <CardFooter className="pt-2 gap-2 flex-col items-stretch">
        {!hasChoice && (
          <output className="text-xs text-muted-foreground">
            {t('syncConflicts.chooseAtLeastOneField')}
          </output>
        )}
        <Button
          variant="default"
          size="sm"
          onClick={handleApply}
          disabled={!hasChoice || isResolving}
        >
          {isResolving
            ? t('syncConflicts.resolving')
            : t('syncConflicts.applyResolution')}
        </Button>
      </CardFooter>
    </Card>
  );
};
