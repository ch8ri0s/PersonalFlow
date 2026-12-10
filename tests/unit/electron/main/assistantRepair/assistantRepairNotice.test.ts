// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 92.9 — the "restart the assistant" notice: en/fr text, the Codex
 * wording, a click to AI Agent Access, nothing on unsupported platforms,
 * and failures that never escape.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('electron', () => ({
  app: { getLocale: () => 'en-US' },
  Notification: undefined,
}));
vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  assistantRepairNoticeText,
  createAssistantRepairNotifier,
} from '../../../../../src/electron/main/assistantRepair/assistantRepairNotice';
import { logger } from '../../../../../src/utils/logger';

function fakeNotificationClass() {
  const shown: FakeNotification[] = [];
  const state = { supported: true, throwOnShow: false };
  class FakeNotification {
    static isSupported = () => state.supported;
    readonly listeners = new Map<string, () => void>();
    constructor(readonly opts: { title: string; body: string }) {}
    on(event: string, listener: () => void) {
      this.listeners.set(event, listener);
      return this;
    }
    show() {
      if (state.throwOnShow) throw new Error('boom');
      shown.push(this);
    }
  }
  return { FakeNotification, shown, state };
}

describe('assistantRepairNoticeText', () => {
  it('names the host twice in English', () => {
    expect(assistantRepairNoticeText('en-GB', 'claude-desktop')).toEqual({
      title: 'PersonalFLOW',
      body: 'PersonalFLOW repaired its entry in Claude Desktop. Restart Claude Desktop to use it.',
    });
  });

  it('reads "ChatGPT desktop and Codex" for codex-cli, in French too', () => {
    expect(assistantRepairNoticeText('en', 'codex-cli').body).toBe(
      'PersonalFLOW repaired its entry in ChatGPT desktop and Codex. Restart ChatGPT desktop and Codex to use it.'
    );
    expect(assistantRepairNoticeText('fr-CH', 'codex-cli').body).toBe(
      "PersonalFLOW a réparé son entrée dans ChatGPT desktop et Codex. Redémarrez ChatGPT desktop et Codex pour l'utiliser."
    );
  });

  it('falls back to English for an unknown locale', () => {
    expect(assistantRepairNoticeText(null, 'claude-desktop').body).toMatch(
      /^PersonalFLOW repaired/
    );
  });
});

describe('createAssistantRepairNotifier', () => {
  let fake: ReturnType<typeof fakeNotificationClass>;
  const openAgentAccess = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    fake = fakeNotificationClass();
  });

  const notifier = () =>
    createAssistantRepairNotifier({
      links: { openAgentAccess },
      notification: fake.FakeNotification,
      getLocale: () => 'fr-FR',
    });

  it('shows one notice in the app locale; a click opens AI Agent Access', () => {
    notifier()('claude-desktop');
    expect(fake.shown).toHaveLength(1);
    expect(fake.shown[0].opts.body).toContain('Redémarrez Claude Desktop');
    fake.shown[0].listeners.get('click')?.();
    expect(openAgentAccess).toHaveBeenCalledTimes(1);
  });

  it('raises nothing when notifications are not supported', () => {
    fake.state.supported = false;
    notifier()('codex-cli');
    expect(fake.shown).toHaveLength(0);
  });

  it('never throws: a failing show or link is logged', () => {
    fake.state.throwOnShow = true;
    expect(() => notifier()('codex-cli')).not.toThrow();
    expect(logger.error).toHaveBeenCalledWith(
      'Assistant repair notice failed',
      expect.objectContaining({ host_id: 'codex-cli' })
    );
    fake.state.throwOnShow = false;
    openAgentAccess.mockImplementationOnce(() => {
      throw new Error('no window');
    });
    notifier()('claude-desktop');
    expect(() => fake.shown[0].listeners.get('click')?.()).not.toThrow();
    expect(logger.error).toHaveBeenCalledWith(
      'Assistant repair notice: link failed',
      expect.any(Object)
    );
  });

  it('never throws when Electron has no Notification class', () => {
    const bare = createAssistantRepairNotifier({ links: { openAgentAccess } });
    expect(() => bare('claude-desktop')).not.toThrow();
  });
});
