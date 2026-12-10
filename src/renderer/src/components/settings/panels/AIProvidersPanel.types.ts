// SPDX-License-Identifier: EUPL-1.2
/**
 * Props for AIProvidersPanel.
 *
 * Story 91.3 (AD-29): the panel shows Ollama only. The Local SLM / cloud
 * mode choice, provider/key types, token usage and the bundled-model
 * download were removed with their UI.
 */

import type { LocalAIGuideRequest } from '../../../pages/settings/useSettingsNavigateListener';

export interface AIProvidersPanelProps {
  'data-testid'?: string;
  /** A deep link's one-shot request to open the local AI guide (Story 91.9). */
  localAIGuideRequest?: LocalAIGuideRequest | null;
}
