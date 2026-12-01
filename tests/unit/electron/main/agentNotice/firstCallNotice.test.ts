// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 71.9 — the first-call notifier: per-host quiet gap, the two texts
 * (en/fr), the click to Agent Activity or AI Agent Access, unsupported
 * platforms, and failures that never escape. Electron's `Notification` and
 * `BackgroundMode` are injected (the `FakeNotification` pattern of
 * `taskReminders.test.ts`).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import {
  createFirstCallNotifier,
  FIRST_CALL_QUIET_GAP_MS,
  type FirstCallNotifier,
} from '../../../../../src/electron/main/agentNotice/firstCallNotice';
import {
  FIRST_CALL_NOTICE_CATALOG,
  firstCallNoticeText,
  resolveNoticeLocale,
} from '../../../../../src/electron/main/agentNotice/firstCallNoticeMessages';
import { ASSISTANT_HOST_IDS } from '../../../../../src/shared/agentSurface/agentSurfaceTypes';
import { logger } from '../../../../../src/utils/logger';

const MINUTE = 60_000;

function fakeNotificationClass() {
  const shown: FakeNotification[] = [];
  const state = { supported: true };
  class FakeNotification {
    static isSupported = () => state.supported;
    readonly listeners = new Map<string, () => void>();
    constructor(readonly opts: { title: string; body: string }) {}
    on(event: string, listener: () => void) {
      this.listeners.set(event, listener);
      return this;
    }
    show() {
      shown.push(this);
    }
    click() {
      this.listeners.get('click')?.();
    }
    emit(event: string) {
      this.listeners.get(event)?.();
    }
  }
  return { FakeNotification, shown, state };
}

describe('createFirstCallNotifier', () => {
  let fake: ReturnType<typeof fakeNotificationClass>;
  let links: {
    openAgentActivity: ReturnType<typeof vi.fn>;
    openAgentAccess: ReturnType<typeof vi.fn>;
  };
  let clock: number;
  let locale: string;
  let notifier: FirstCallNotifier;

  beforeEach(() => {
    vi.mocked(logger.error).mockClear();
    fake = fakeNotificationClass();
    links = { openAgentActivity: vi.fn(), openAgentAccess: vi.fn() };
    clock = 1_000_000;
    locale = 'en-US';
    notifier = createFirstCallNotifier({
      links,
      notification: fake.FakeNotification,
      getLocale: () => locale,
      now: () => clock,
    });
  });

  const bodies = () => fake.shown.map((notice) => notice.opts.body);

  it('enabled first call: one notice naming the host; a click opens Agent Activity', () => {
    notifier.noteCall('claude-code', 'enabled');
    expect(fake.shown).toHaveLength(1);
    expect(fake.shown[0].opts).toEqual({
      title: 'PersonalFLOW',
      body: 'Claude Code started using PersonalFLOW',
    });
    fake.shown[0].click();
    expect(links.openAgentActivity).toHaveBeenCalledTimes(1);
    expect(links.openAgentAccess).not.toHaveBeenCalled();
  });

  it('pending first call: the pending text; a click opens AI Agent Access', () => {
    notifier.noteCall('cursor', 'pending');
    expect(bodies()).toEqual([
      'Cursor wants to use PersonalFLOW. Review it in AI Agent Access.',
    ]);
    fake.shown[0].click();
    expect(links.openAgentAccess).toHaveBeenCalledTimes(1);
    expect(links.openAgentActivity).not.toHaveBeenCalled();
  });

  it('a second call 5 min later: no notice', () => {
    notifier.noteCall('claude-code', 'enabled');
    clock += 5 * MINUTE;
    notifier.noteCall('claude-code', 'enabled');
    expect(fake.shown).toHaveLength(1);
  });

  it('the quiet gap is measured from the last call, not the last notice', () => {
    notifier.noteCall('claude-code', 'enabled');
    clock += 20 * MINUTE;
    notifier.noteCall('claude-code', 'enabled');
    clock += 20 * MINUTE; // 40 min after the notice, 20 after the last call
    notifier.noteCall('claude-code', 'enabled');
    expect(fake.shown).toHaveLength(1);
  });

  it('30 min quiet: one new notice (the gap is inclusive)', () => {
    notifier.noteCall('claude-code', 'enabled');
    clock += FIRST_CALL_QUIET_GAP_MS - 1;
    notifier.noteCall('claude-code', 'enabled');
    expect(fake.shown).toHaveLength(1);
    clock += FIRST_CALL_QUIET_GAP_MS;
    notifier.noteCall('claude-code', 'enabled');
    expect(fake.shown).toHaveLength(2);
    expect(FIRST_CALL_QUIET_GAP_MS).toBe(30 * MINUTE);
  });

  it('two hosts within a minute: one notice each', () => {
    notifier.noteCall('claude-code', 'enabled');
    clock += 30_000;
    notifier.noteCall('cursor', 'enabled');
    expect(bodies()).toEqual([
      'Claude Code started using PersonalFLOW',
      'Cursor started using PersonalFLOW',
    ]);
  });

  it('a revoked host, a legacy host with no grant, or no grant read: no notice', () => {
    notifier.noteCall('codex-cli', 'revoked');
    notifier.noteCall('legacy-unnamed', 'none');
    notifier.noteCall('goose', null);
    expect(fake.shown).toHaveLength(0);
  });

  it('a refused call records nothing: access off then on, the next call fires', () => {
    notifier.noteCall('claude-code', null); // agent access was off
    clock += MINUTE;
    notifier.noteCall('claude-code', 'enabled');
    expect(bodies()).toEqual(['Claude Code started using PersonalFLOW']);
  });

  it('revoked then enabled within the gap: the first enabled call fires', () => {
    notifier.noteCall('codex-cli', 'revoked');
    clock += MINUTE;
    notifier.noteCall('codex-cli', 'enabled');
    expect(bodies()).toEqual(['Codex started using PersonalFLOW']);
  });

  it('refused calls do not restart the gap of a host that notified before', () => {
    notifier.noteCall('claude-code', 'enabled');
    clock += 20 * MINUTE;
    notifier.noteCall('claude-code', 'revoked');
    clock += 10 * MINUTE; // 30 min after the last enabled call
    notifier.noteCall('claude-code', 'enabled');
    expect(fake.shown).toHaveLength(2);
  });

  it('a pending host enabled within the gap gets "started using" at once, once', () => {
    notifier.noteCall('cursor', 'pending');
    clock += MINUTE;
    notifier.noteCall('cursor', 'pending');
    clock += MINUTE;
    notifier.noteCall('cursor', 'enabled');
    clock += MINUTE;
    notifier.noteCall('cursor', 'enabled');
    expect(bodies()).toEqual([
      'Cursor wants to use PersonalFLOW. Review it in AI Agent Access.',
      'Cursor started using PersonalFLOW',
    ]);
  });

  it('a show that throws records nothing, so the next call retries; the log names host and kind', () => {
    let failing = true;
    const original = fake.FakeNotification.prototype.show;
    fake.FakeNotification.prototype.show = function (this: never) {
      if (failing) throw new Error('daemon gone');
      original.call(this);
    };
    notifier.noteCall('claude-code', 'enabled');
    expect(fake.shown).toHaveLength(0);
    expect(logger.error).toHaveBeenCalledWith('First-call notice failed', {
      host_id: 'claude-code',
      kind: 'enabled',
      error: 'daemon gone',
    });
    failing = false;
    clock += MINUTE;
    notifier.noteCall('claude-code', 'enabled');
    expect(fake.shown).toHaveLength(1);
  });

  it('a notice that fails, closes or is clicked is released (no leak, no throw)', () => {
    notifier.noteCall('claude-code', 'enabled');
    notifier.noteCall('cursor', 'enabled');
    notifier.noteCall('goose', 'pending');
    const [failed, closed, clicked] = fake.shown;
    expect(failed.listeners.has('failed')).toBe(true);
    expect(closed.listeners.has('close')).toBe(true);
    expect(() => {
      failed.emit('failed');
      closed.emit('close');
      clicked.click();
    }).not.toThrow();
    expect(links.openAgentAccess).toHaveBeenCalledTimes(1);
  });

  it('defaults to a monotonic clock', () => {
    const spy = vi.spyOn(performance, 'now');
    const plain = createFirstCallNotifier({
      links,
      notification: fake.FakeNotification,
      getLocale: () => 'en',
    });
    plain.noteCall('claude-code', 'enabled');
    expect(spy).toHaveBeenCalled();
    expect(fake.shown).toHaveLength(1);
    spy.mockRestore();
  });

  it('unsupported: no notice, no throw, the time is still recorded', () => {
    fake.state.supported = false;
    expect(() => notifier.noteCall('claude-code', 'enabled')).not.toThrow();
    expect(fake.shown).toHaveLength(0);
    fake.state.supported = true;
    clock += MINUTE;
    notifier.noteCall('claude-code', 'enabled');
    expect(fake.shown).toHaveLength(0);
  });

  it('French locale: French text', () => {
    locale = 'fr-CH';
    notifier.noteCall('claude-code', 'enabled');
    notifier.noteCall('cursor', 'pending');
    expect(bodies()).toEqual([
      'Claude Code a commencé à utiliser PersonalFLOW',
      'Cursor souhaite utiliser PersonalFLOW. Vérifiez-le dans Paramètres › Accès agent IA.',
    ]);
  });

  it('legacy-unnamed reads "an assistant (before upgrade)", capitalised', () => {
    notifier.noteCall('legacy-unnamed', 'enabled');
    expect(bodies()).toEqual([
      'An assistant (before upgrade) started using PersonalFLOW',
    ]);
  });

  it('a failing Notification or link is caught and logged, never thrown', () => {
    const broken = createFirstCallNotifier({
      links,
      notification: class {
        static isSupported = () => true;
        constructor() {
          throw new Error('no notification server');
        }
      } as never,
      getLocale: () => 'en',
      now: () => clock,
    });
    expect(() => broken.noteCall('claude-code', 'enabled')).not.toThrow();
    expect(logger.error).toHaveBeenCalledWith(
      'First-call notice failed',
      expect.anything()
    );

    links.openAgentActivity.mockImplementation(() => {
      throw new Error('window gone');
    });
    notifier.noteCall('claude-code', 'enabled');
    expect(() => fake.shown[0].click()).not.toThrow();
    expect(logger.error).toHaveBeenCalledWith(
      'First-call notice: link failed',
      expect.anything()
    );
  });

  it('a throwing clock or locale is caught too', () => {
    const broken = createFirstCallNotifier({
      links,
      notification: fake.FakeNotification,
      getLocale: () => {
        throw new Error('no locale');
      },
      now: () => clock,
    });
    expect(() => broken.noteCall('claude-code', 'enabled')).not.toThrow();
    expect(fake.shown).toHaveLength(0);
  });
});

describe('first-call notice catalog', () => {
  it('en and fr have the same keys and a name for every host id', () => {
    for (const locale of ['en', 'fr'] as const) {
      const catalog = FIRST_CALL_NOTICE_CATALOG[locale];
      expect(Object.keys(catalog.hostNames).sort()).toEqual(
        [...ASSISTANT_HOST_IDS].sort()
      );
      expect(Object.keys(catalog.body).sort()).toEqual(['enabled', 'pending']);
      for (const name of Object.values(catalog.hostNames)) {
        expect(name.trim()).not.toBe('');
      }
    }
    expect(FIRST_CALL_NOTICE_CATALOG.en.hostNames['legacy-unnamed']).toBe(
      'an assistant (before upgrade)'
    );
  });

  it('every text names the host and neither a contact nor a tool', () => {
    for (const locale of ['en', 'fr']) {
      for (const kind of ['enabled', 'pending'] as const) {
        const { body } = firstCallNoticeText(locale, kind, 'claude-code');
        expect(body).toContain('Claude Code');
        expect(body).not.toMatch(/find-contacts|contact /i);
      }
    }
  });

  it('resolves fr-* to French and anything else to English', () => {
    expect(resolveNoticeLocale('fr-CH')).toBe('fr');
    expect(resolveNoticeLocale('FR')).toBe('fr');
    expect(resolveNoticeLocale('de-CH')).toBe('en');
    expect(resolveNoticeLocale(undefined)).toBe('en');
  });
});
