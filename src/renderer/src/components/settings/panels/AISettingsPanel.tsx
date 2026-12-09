// SPDX-License-Identifier: EUPL-1.2
/**
 * AISettingsPanel — the "AI" settings tab: deduplication stats and
 * thresholds. Local AI (Ollama) lives in the "AI Providers" tab.
 *
 * History: this panel used to offer an "OpenAI (API)" provider option, a
 * "Prompt Management" card, an AI hardware card recommending a runtime for
 * the bundled model, and a card naming the bundled Gemma model. Story 91.3
 * (AD-29) removed the last two with the bundled generation model: nothing
 * generates on it any more, so neither card described anything real.
 */
import { FC } from 'react';
import DeduplicationStatsPanel from './DeduplicationStatsPanel';

export interface AISettingsPanelProps {
  'data-testid'?: string;
}

const AISettingsPanel: FC<AISettingsPanelProps> = ({
  'data-testid': dataTestId,
}) => (
  <div className="space-y-6" data-testid={dataTestId || 'ai-settings-panel'}>
    <DeduplicationStatsPanel dataTestId={dataTestId} />
  </div>
);

export default AISettingsPanel;
