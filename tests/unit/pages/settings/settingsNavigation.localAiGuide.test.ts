// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 91.9 — the local AI guide's deep-link shapes: the navigate detail
 * accepts only `guide: 'localAi'` on AI Providers, and the router state the
 * chat and palette links send.
 */
import { describe, it, expect, vi } from 'vitest';
import {
  SETTINGS_NAVIGATE_EVENT,
  isLocalAIGuideRouterState,
  isSettingsNavigateDetail,
  localAIGuideRouterState,
  navigateToLocalAIGuide,
} from '../../../../src/renderer/src/pages/settings/settingsNavigation';

describe('settingsNavigation — local AI guide (Story 91.9)', () => {
  it('accepts AI Providers with or without the localAi guide, and nothing else', () => {
    expect(isSettingsNavigateDetail({ tab: 'aiProviders' })).toBe(true);
    expect(
      isSettingsNavigateDetail({ tab: 'aiProviders', guide: 'localAi' })
    ).toBe(true);
    expect(
      isSettingsNavigateDetail({ tab: 'aiProviders', guide: 'other' })
    ).toBe(false);
  });

  it('navigateToLocalAIGuide dispatches the guide request', () => {
    const listener = vi.fn();
    window.addEventListener(SETTINGS_NAVIGATE_EVENT, listener);
    try {
      navigateToLocalAIGuide();
    } finally {
      window.removeEventListener(SETTINGS_NAVIGATE_EVENT, listener);
    }
    expect((listener.mock.calls[0][0] as CustomEvent).detail).toEqual({
      tab: 'aiProviders',
      guide: 'localAi',
    });
  });

  it('the router state round-trips and rejects other states', () => {
    expect(localAIGuideRouterState()).toEqual({ openLocalAIGuide: true });
    expect(isLocalAIGuideRouterState(localAIGuideRouterState())).toBe(true);
    expect(isLocalAIGuideRouterState({ openAiProviders: true })).toBe(false);
    expect(isLocalAIGuideRouterState(null)).toBe(false);
  });
});
