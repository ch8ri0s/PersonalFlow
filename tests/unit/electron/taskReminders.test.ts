/**
 * Electron binding of the task reminder runtime (M9, AD-19).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as electron from 'electron';

const shown: Array<{ title: string; body: string }> = [];
let supported = true;
const powerHandlers = new Map<string, () => void>();

class FakeNotification {
  static isSupported = () => supported;
  constructor(private readonly opts: { title: string; body: string }) {}
  show() {
    shown.push(this.opts);
  }
}

const powerMonitor = {
  on: vi.fn((event: string, handler: () => void) => {
    powerHandlers.set(event, handler);
  }),
  removeListener: vi.fn((event: string) => {
    powerHandlers.delete(event);
  }),
};

import {
  createElectronReminderPlatform,
  startTaskReminders,
  stopTaskReminders,
  notifyTaskWrite,
} from '../../../src/electron/taskReminders';

describe('createElectronReminderPlatform', () => {
  beforeEach(() => {
    shown.length = 0;
    supported = true;
    powerHandlers.clear();
    Object.assign(electron as any, {
      Notification: FakeNotification,
      powerMonitor,
      app: {
        ...(electron as any).app,
        getLocale: () => 'fr-CH',
      },
    });
  });

  it('shows an Electron Notification', () => {
    createElectronReminderPlatform().showNotification({
      title: 'Rappel',
      body: 'Appeler Anna',
    });
    expect(shown).toEqual([{ title: 'Rappel', body: 'Appeler Anna' }]);
  });

  it('is a no-op when notifications are not supported', () => {
    supported = false;
    createElectronReminderPlatform().showNotification({
      title: 'a',
      body: 'b',
    });
    expect(shown).toEqual([]);
  });

  it('reports the app locale', () => {
    expect(createElectronReminderPlatform().locale()).toBe('fr-CH');
  });

  it('subscribes to resume and unlock-screen and unsubscribes both', () => {
    const listener = vi.fn();
    const unsubscribe = createElectronReminderPlatform().onResume(listener);
    expect([...powerHandlers.keys()].sort()).toEqual([
      'resume',
      'unlock-screen',
    ]);

    powerHandlers.get('resume')!();
    powerHandlers.get('unlock-screen')!();
    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    expect(powerHandlers.size).toBe(0);
  });
});

describe('startTaskReminders / stopTaskReminders / notifyTaskWrite', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 2, 25, 10, 0));
    powerHandlers.clear();
    Object.assign(electron as any, {
      Notification: FakeNotification,
      powerMonitor,
      app: { ...(electron as any).app, getLocale: () => 'en-US' },
    });
  });
  afterEach(() => {
    stopTaskReminders();
    vi.useRealTimers();
  });

  const entityService = {
    searchEntities: vi.fn(async () => ({ success: true, data: [] })),
  };
  const relationshipService = {
    queryRelations: vi.fn(async () => ({ success: true, data: [] })),
  };

  it('does nothing when the KG services are missing', async () => {
    await expect(startTaskReminders({})).resolves.toBeUndefined();
    expect(powerHandlers.size).toBe(0);
    expect(() => notifyTaskWrite()).not.toThrow();
  });

  it('starts the runtime and subscribes to power events', async () => {
    await startTaskReminders({
      kgEntityService: entityService as any,
      kgRelationshipService: relationshipService as any,
      kgSettingsService: null,
      activityRegistryService: null,
    });
    expect(powerHandlers.size).toBe(2);
    expect(entityService.searchEntities).toHaveBeenCalled();
  });

  it('starting twice replaces the previous runtime (one set of listeners)', async () => {
    const services = {
      kgEntityService: entityService as any,
      kgRelationshipService: relationshipService as any,
    };
    await startTaskReminders(services);
    await startTaskReminders(services);
    expect(powerHandlers.size).toBe(2);
    stopTaskReminders();
    expect(powerHandlers.size).toBe(0);
  });

  it('notifyTaskWrite re-reads the task list once started', async () => {
    await startTaskReminders({
      kgEntityService: entityService as any,
      kgRelationshipService: relationshipService as any,
    });
    const calls = entityService.searchEntities.mock.calls.length;
    notifyTaskWrite();
    await vi.advanceTimersByTimeAsync(0);
    expect(entityService.searchEntities.mock.calls.length).toBeGreaterThan(
      calls
    );
  });
});
