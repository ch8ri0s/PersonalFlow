// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 77.1 — the Inbox's From agents filter: every source, or only
 * suggestions an assistant host proposed (`source_context` starting
 * `agent:`). It combines with the status, type and confidence filters and is
 * saved with them (`useSuggestionsInbox`).
 */
import { useTranslation } from 'react-i18next';
import { ChevronDown } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui/shadcn/select';
import type { SuggestionSourceFilter } from './useSuggestionsInbox';

export interface SourceFilterSelectProps {
  value: SuggestionSourceFilter;
  onChange: (value: SuggestionSourceFilter) => void;
}

export const SourceFilterSelect = ({
  value,
  onChange,
}: SourceFilterSelectProps) => {
  const { t } = useTranslation();
  return (
    <Select
      value={value}
      onValueChange={(v) => onChange(v === 'agents' ? 'agents' : 'all')}
    >
      <SelectTrigger
        className="w-auto h-8 text-sm gap-1 border-dashed"
        aria-label={t('suggestions.agentSource.filterBySource')}
      >
        <ChevronDown className="h-3.5 w-3.5 opacity-50" aria-hidden="true" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">
          {t('suggestions.agentSource.allSources')}
        </SelectItem>
        <SelectItem value="agents">
          {t('suggestions.agentSource.fromAgents')}
        </SelectItem>
      </SelectContent>
    </Select>
  );
};
