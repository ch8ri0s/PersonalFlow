// SPDX-License-Identifier: EUPL-1.2
/**
 * AgentHostPermissions — one host's configuration in the settings host
 * matrix (Story 71.4): per-tool mode, the merge line, the redacted fields
 * and Summaries Only. Every change is handed to `onUpdate`, which writes
 * through `kg:privacy:updateAgentHostGrant` (the single grant writer).
 *
 * - read tools: On / Off;
 * - write and propose-only tools: Off / Propose, and Direct shown disabled
 *   (Story 79.2). Only `add-note` and `record-interaction` will ever take
 *   Direct (AD-23), so only they say "not yet available";
 * - merge line: Off / Propose (never Direct).
 */
import { FC, useMemo } from 'react';
import {
  Checkbox,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import type { AgentHostGrant } from '../../../ipc/operations';
import type { AgentHostGrantChanges } from '../../../hooks/privacy/useAgentHostGrants';
import {
  MERGE_MODES,
  READ_TOOL_MODES,
  REDACTION_FIELDS,
  isDirectEligibleTool,
  type AgentMergeMode,
} from '../../../../../shared/agentSurface/agentHostGrant';
import { agentToolLabel, hostsKey } from './agentHostMatrixLabels';

type ToolModeRow = AgentHostGrant['toolModes'][number];

const SELECT_TRIGGER_CLASS =
  'h-8 w-48 border border-border bg-background hover:bg-accent';

interface ToolModeSelectProps {
  hostId: string;
  hostLabel: string;
  entry: ToolModeRow;
  disabled: boolean;
  onUpdate: (changes: AgentHostGrantChanges) => void;
}

const ToolModeSelect: FC<ToolModeSelectProps> = ({
  hostId,
  hostLabel,
  entry,
  disabled,
  onUpdate,
}) => {
  const { tSettings } = useTranslation();
  const toolLabel = agentToolLabel(entry.tool, tSettings);
  const isRead = entry.toolClass === 'read';
  const testId = `agent-host-mode-${hostId}-${entry.tool}`;
  return (
    <li className="flex items-center justify-between gap-4 py-1">
      <span className="text-sm text-foreground">{toolLabel}</span>
      <Select
        value={entry.mode}
        disabled={disabled}
        onValueChange={(mode) =>
          onUpdate({ toolModes: [{ tool: entry.tool, mode }] })
        }
      >
        <SelectTrigger
          className={SELECT_TRIGGER_CLASS}
          aria-label={tSettings(hostsKey('toolModeLabel'), {
            tool: toolLabel,
            host: hostLabel,
          })}
          data-testid={testId}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent align="end">
          {isRead ? (
            READ_TOOL_MODES.map((mode) => (
              <SelectItem key={mode} value={mode}>
                {tSettings(hostsKey(`modes.${mode}`))}
              </SelectItem>
            ))
          ) : (
            <>
              <SelectItem value="off">
                {tSettings(hostsKey('modes.off'))}
              </SelectItem>
              <SelectItem value="propose">
                {tSettings(hostsKey('modes.propose'))}
              </SelectItem>
              <SelectItem
                value="direct"
                disabled
                data-testid={`${testId}-direct`}
              >
                {tSettings(
                  hostsKey(
                    isDirectEligibleTool(entry.tool)
                      ? 'modes.directNotYet'
                      : 'modes.directNotForTool'
                  )
                )}
              </SelectItem>
            </>
          )}
        </SelectContent>
      </Select>
    </li>
  );
};

export interface AgentHostPermissionsProps {
  grant: AgentHostGrant;
  hostLabel: string;
  disabled: boolean;
  onUpdate: (changes: AgentHostGrantChanges) => void;
}

const AgentHostPermissions: FC<AgentHostPermissionsProps> = ({
  grant,
  hostLabel,
  disabled,
  onUpdate,
}) => {
  const { tSettings } = useTranslation();
  const hostId = grant.hostId;
  const groups = useMemo(
    () => [
      {
        id: 'read',
        entries: grant.toolModes.filter((e) => e.toolClass === 'read'),
      },
      {
        id: 'write',
        entries: grant.toolModes.filter((e) => e.toolClass !== 'read'),
      },
    ],
    [grant.toolModes]
  );

  const toggleRedaction = (field: string, hidden: boolean) => {
    const next = hidden
      ? [...grant.redactedFields, field]
      : grant.redactedFields.filter((f) => f !== field);
    onUpdate({
      redactedFields: REDACTION_FIELDS.filter((f) => next.includes(f)),
    });
  };

  return (
    <div
      className="space-y-4 pt-3"
      data-testid={`agent-host-permissions-${hostId}`}
    >
      {groups.map((group) => (
        <section key={group.id} className="space-y-1">
          <h5 className="text-xs font-medium uppercase text-muted-foreground">
            {tSettings(hostsKey(`toolGroups.${group.id}`))}
          </h5>
          <ul>
            {group.entries.map((entry) => (
              <ToolModeSelect
                key={entry.tool}
                hostId={hostId}
                hostLabel={hostLabel}
                entry={entry}
                disabled={disabled}
                onUpdate={onUpdate}
              />
            ))}
          </ul>
        </section>
      ))}

      <section className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm text-foreground">
            {tSettings(hostsKey('merge.label'))}
          </p>
          <p className="text-xs text-muted-foreground">
            {tSettings(hostsKey('merge.description'))}
          </p>
        </div>
        <Select
          value={grant.mergeMode}
          disabled={disabled}
          onValueChange={(mode) =>
            onUpdate({ mergeMode: mode as AgentMergeMode })
          }
        >
          <SelectTrigger
            className={SELECT_TRIGGER_CLASS}
            aria-label={tSettings(hostsKey('merge.selectLabel'), {
              host: hostLabel,
            })}
            data-testid={`agent-host-merge-${hostId}`}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {MERGE_MODES.map((mode) => (
              <SelectItem key={mode} value={mode}>
                {tSettings(hostsKey(`modes.${mode}`))}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </section>

      <fieldset className="space-y-2">
        <legend className="text-sm text-foreground">
          {tSettings(hostsKey('redaction.title'))}
        </legend>
        {REDACTION_FIELDS.map((field) => {
          const id = `agent-host-redact-${hostId}-${field}`;
          return (
            <div key={field} className="flex items-center gap-2">
              <Checkbox
                id={id}
                checked={grant.redactedFields.includes(field)}
                disabled={disabled}
                onCheckedChange={(checked) =>
                  toggleRedaction(field, checked === true)
                }
                data-testid={id}
              />
              <Label htmlFor={id} className="text-sm font-normal">
                {tSettings(hostsKey(`redaction.fields.${field}`))}
              </Label>
            </div>
          );
        })}
      </fieldset>

      <section className="flex items-center justify-between gap-4">
        <div>
          <p className="text-sm text-foreground">
            {tSettings(hostsKey('summariesOnly.label'))}
          </p>
          <p className="text-xs text-muted-foreground">
            {tSettings(hostsKey('summariesOnly.description'))}
          </p>
        </div>
        <Switch
          checked={grant.summariesOnly}
          disabled={disabled}
          onCheckedChange={(checked: boolean) =>
            onUpdate({ summariesOnly: checked })
          }
          aria-label={tSettings(hostsKey('summariesOnly.toggleLabel'), {
            host: hostLabel,
          })}
          data-testid={`agent-host-summaries-${hostId}`}
        />
      </section>
    </div>
  );
};

export default AgentHostPermissions;
