/**
 * @vitest-environment happy-dom
 *
 * App root — the OAuth completion bridges must stay mounted (Story 54.1
 * review; the App-mount half of DW-3).
 *
 * The bridge hooks are unit-tested by calling them directly, so deleting
 * `useOutlookOAuthCompleted()` / `useGmailOAuthCompleted()` from App.tsx used
 * to leave every test green, while after a browser sign-in the card stayed
 * "not connected", no toast appeared and the consent confirmation never
 * fired. This renders the real App (routes and theme stubbed) and drives each
 * main-process completion event through `kg.on`.
 */
import React from 'react';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../../../src/renderer/src/App';
import { OUTLOOK_OAUTH_COMPLETED_EVENT } from '../../../src/shared/ipcChannelAllowlist';
import {
  resetOutlookOAuthCompletionStore,
  subscribeToOutlookOAuthCompletion,
} from '../../../src/renderer/src/hooks/app/outlookOAuthCompletionStore';
import {
  resetGmailOAuthCompletionStore,
  subscribeToGmailOAuthCompletion,
} from '../../../src/renderer/src/hooks/app/gmailOAuthCompletionStore';
import {
  resetHiddenSourcesForTests,
  setHiddenSourcesForTests,
} from '../../../src/renderer/src/hooks/app/useHiddenSources';

const toast = {
  success: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warning: vi.fn(),
  dismiss: vi.fn(),
};
// Stable reference: the bridges list `t` as an effect dependency.
const translate = (key: string) => key;

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: translate }),
}));
vi.mock('../../../src/renderer/src/i18n', () => ({
  initializeLanguageFromSettings: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../../src/renderer/src/layout/AppRoutes', () => ({
  AppRoutes: () => null,
}));
vi.mock('../../../src/renderer/src/components/GlobalConfirmationModal', () => ({
  GlobalConfirmationModal: () => null,
}));
vi.mock('../../../src/renderer/src/hooks/app/useStartupOptimization', () => ({
  useStartupOptimization: () => ({ deferredAsyncAction: () => () => {} }),
}));
vi.mock('../../../src/renderer/src/hooks/app/useTheme', () => ({
  useTheme: () => ({ isDarkMode: false }),
}));
vi.mock('../../../src/renderer/src/hooks/app/useToast', () => ({
  useToast: () => toast,
}));

const COMPLETION = {
  integration_id: 'int-1',
  email: 'ada@contoso.com',
  oauth_state: 'state-1',
};

describe('App — OAuth completion bridges', () => {
  const handlers = new Map<string, (data?: unknown) => void>();

  beforeEach(() => {
    vi.clearAllMocks();
    handlers.clear();
    resetOutlookOAuthCompletionStore();
    resetGmailOAuthCompletionStore();
    Object.defineProperty(globalThis, 'kg', {
      value: {
        on: vi.fn((channel: string, handler: (data?: unknown) => void) => {
          handlers.set(channel, handler);
          return () => handlers.delete(channel);
        }),
      },
      writable: true,
      configurable: true,
    });
    // The bridges pin today's behaviour: hidden-sources list inactive.
    setHiddenSourcesForTests([]);
  });

  afterEach(() => {
    resetHiddenSourcesForTests();
  });

  // Story 89.2 (AD-31): with the list active, no Gmail or Outlook listener
  // mounts, so no completion or sync-progress channel is subscribed.
  it('mounts no Gmail or Outlook listener while those sources are hidden', () => {
    setHiddenSourcesForTests(['gmail', 'linkedin', 'calendar', 'outlook']);

    render(<App />);

    const channels = [...handlers.keys()];
    expect(channels).not.toContain('gmail:oauth:completed');
    expect(channels).not.toContain(OUTLOOK_OAUTH_COMPLETED_EVENT);
    expect(channels.filter((c) => /gmail|outlook/i.test(c))).toEqual([]);
  });

  it.each([
    {
      name: 'Outlook',
      channel: OUTLOOK_OAUTH_COMPLETED_EVENT,
      subscribe: subscribeToOutlookOAuthCompletion,
    },
    {
      name: 'Gmail',
      channel: 'gmail:oauth:completed',
      subscribe: subscribeToGmailOAuthCompletion,
    },
  ])(
    'forwards a $name completion event to its completion store',
    ({ channel, subscribe }) => {
      const listener = vi.fn();
      subscribe(listener);

      render(<App />);

      expect(handlers.has(channel)).toBe(true);
      handlers.get(channel)?.(COMPLETION);
      expect(listener).toHaveBeenCalledWith({
        integrationId: 'int-1',
        email: 'ada@contoso.com',
        oauthAttemptId: 'state-1',
      });
    }
  );
});
