// SPDX-License-Identifier: EUPL-1.2
/**
 * Props for AIProvidersPanel.
 *
 * Story 91.10 (AD-29): the panel is Settings → Local AI (status, model in
 * use, model picker, setup guide). No provider, key, usage, bundled-model or
 * hardware UI remains.
 */

import type { LocalAIGuideRequest } from '../../../pages/settings/useSettingsNavigateListener';

export interface AIProvidersPanelProps {
  'data-testid'?: string;
  /** A deep link's one-shot request to open the local AI guide (Story 91.9). */
  localAIGuideRequest?: LocalAIGuideRequest | null;
}
