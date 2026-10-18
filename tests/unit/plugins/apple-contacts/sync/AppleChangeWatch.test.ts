// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * DW-208 / DW-260 / DW-262 -- the consent-gated lifecycle of the live Apple
 * change-history watch, and the mac_contacts Consent-write subscription that
 * drives it. Native-module-free: the bridge is a scripted double.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  AppleChangeWatch,
  CONSENT_CHANGE_SETTLE_MS,
  isMacContactsConsentChange,
  subscribeMacContactsConsentChanges,
  type AppleChangeWatchDeps,
} from '../../../../../src/plugins/apple-contacts/sync/AppleChangeWatch';
import type { PluginEntityChange } from '../../../../../src/plugins/core/types';

const originalPlatform = process.platform;

function setPlatform(value: string): void {
  Object.defineProperty(process, 'platform', {
    value,
    writable: true,
    configurable: true,
  });
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function makeWatch(overrides: Partial<AppleChangeWatchDeps> = {}) {
  const bridge = {
    enable: vi.fn().mockResolvedValue(undefined),
    stopWatching: vi.fn().mockResolvedValue(undefined),
  };
  const checkMacContactsConsent = vi.fn().mockResolvedValue('allow');
  const getPermissionStatus = vi
    .fn()
    .mockResolvedValue({ success: true, data: { status: 'authorized' } });
  const watch = new AppleChangeWatch({
    bridge,
    checkMacContactsConsent,
    getPermissionStatus,
    ...overrides,
  });
  return { watch, bridge, checkMacContactsConsent, getPermissionStatus };
}

function consentChange(
  integration: string,
  overrides: Partial<PluginEntityChange> = {}
): PluginEntityChange {
  return {
    operation: 'updated',
    entityId: 'c1',
    entityType: 'Consent',
    entity: {
      id: 'c1',
      type: 'Consent',
      properties: { integration_type: integration },
    } as PluginEntityChange['entity'],
    ...overrides,
  };
}

describe('AppleChangeWatch', () => {
  beforeEach(() => setPlatform('darwin'));
  afterEach(() => setPlatform(originalPlatform));

  it('starts once consent allows and TCC is authorized, and never enables a running watch again', async () => {
    const { watch, bridge } = makeWatch();

    expect(await watch.ensureStarted()).toBe(true);
    expect(await watch.ensureStarted()).toBe(true);

    expect(bridge.enable).toHaveBeenCalledTimes(1);
    expect(watch.isRunning()).toBe(true);
  });

  it('reads consent before TCC and starts nothing when consent refuses', async () => {
    const { watch, bridge, getPermissionStatus } = makeWatch({
      checkMacContactsConsent: vi.fn().mockResolvedValue('CONSENT_REQUIRED'),
    });

    expect(await watch.ensureStarted()).toBe(false);

    expect(getPermissionStatus).not.toHaveBeenCalled();
    expect(bridge.enable).not.toHaveBeenCalled();
  });

  it('treats a consent read that throws as refused (fail closed)', async () => {
    const { watch, bridge } = makeWatch({
      checkMacContactsConsent: vi.fn().mockRejectedValue(new Error('io')),
    });

    expect(await watch.ensureStarted()).toBe(false);
    expect(await watch.reconcile()).toBe('CONSENT_UNAVAILABLE');
    expect(bridge.enable).not.toHaveBeenCalled();
  });

  it('starts nothing without TCC, off darwin, or on a bridge with no watch seam', async () => {
    const denied = makeWatch({
      getPermissionStatus: vi
        .fn()
        .mockResolvedValue({ success: true, data: { status: 'denied' } }),
    });
    expect(await denied.watch.ensureStarted()).toBe(false);
    expect(denied.bridge.enable).not.toHaveBeenCalled();

    const noSeam = makeWatch({ bridge: {} });
    expect(await noSeam.watch.ensureStarted()).toBe(false);
    expect(noSeam.checkMacContactsConsent).not.toHaveBeenCalled();

    setPlatform('linux');
    const offDarwin = makeWatch();
    expect(await offDarwin.watch.ensureStarted()).toBe(false);
    expect(offDarwin.bridge.enable).not.toHaveBeenCalled();
  });

  it('a failed enable stays retryable', async () => {
    const { watch, bridge } = makeWatch();
    bridge.enable.mockRejectedValueOnce(new Error('helper spawn failed'));

    expect(await watch.ensureStarted()).toBe(false);
    expect(await watch.ensureStarted()).toBe(true);
    expect(bridge.enable).toHaveBeenCalledTimes(2);
  });

  it('stop() stops only a running watch', async () => {
    const { watch, bridge } = makeWatch();

    await watch.stop('CONSENT_REQUIRED');
    expect(bridge.stopWatching).not.toHaveBeenCalled();

    await watch.ensureStarted();
    await watch.stop('CONSENT_REQUIRED');
    await watch.stop('CONSENT_REQUIRED');

    expect(bridge.stopWatching).toHaveBeenCalledTimes(1);
    expect(watch.isRunning()).toBe(false);
  });

  it('a failed stop keeps the watch marked running, so the next refusal retries and no start doubles it', async () => {
    const { watch, bridge } = makeWatch();
    await watch.ensureStarted();
    bridge.stopWatching.mockRejectedValueOnce(new Error('rpc timeout'));

    await watch.stop('CONSENT_REQUIRED');
    expect(watch.isRunning()).toBe(true);
    expect(await watch.ensureStarted()).toBe(true);
    expect(bridge.enable).toHaveBeenCalledTimes(1);

    await watch.stop('CONSENT_REQUIRED');
    expect(bridge.stopWatching).toHaveBeenCalledTimes(2);
    expect(watch.isRunning()).toBe(false);
  });

  it('a bridge without stopWatching is never reported stopped', async () => {
    const enable = vi.fn().mockResolvedValue(undefined);
    const { watch } = makeWatch({ bridge: { enable } });
    await watch.ensureStarted();

    await watch.stop('CONSENT_REQUIRED');

    expect(watch.isRunning()).toBe(true);
  });

  it('reconcile() reads consent once and starts or stops accordingly', async () => {
    const { watch, bridge, checkMacContactsConsent } = makeWatch();

    expect(await watch.reconcile()).toBe('allow');
    expect(checkMacContactsConsent).toHaveBeenCalledTimes(1);
    expect(bridge.enable).toHaveBeenCalledTimes(1);

    checkMacContactsConsent.mockResolvedValue('CONSENT_REQUIRED');
    expect(await watch.reconcile()).toBe('CONSENT_REQUIRED');
    expect(bridge.stopWatching).toHaveBeenCalledTimes(1);
  });

  it('runs operations one at a time, in call order, each reading consent when it runs', async () => {
    const { watch, bridge, checkMacContactsConsent } = makeWatch();
    const enableHeld = deferred();
    bridge.enable.mockReturnValueOnce(enableHeld.promise);

    const start = watch.ensureStarted();
    // Requested while consent still allows, but it runs after the start.
    const reconcile = watch.reconcile();
    await vi.waitFor(() => expect(bridge.enable).toHaveBeenCalledTimes(1));
    checkMacContactsConsent.mockResolvedValue('CONSENT_REQUIRED');
    expect(bridge.stopWatching).not.toHaveBeenCalled();

    enableHeld.resolve();
    expect(await start).toBe(true);
    expect(await reconcile).toBe('CONSENT_REQUIRED');

    expect(bridge.stopWatching).toHaveBeenCalledTimes(1);
    expect(bridge.enable.mock.invocationCallOrder[0]).toBeLessThan(
      bridge.stopWatching.mock.invocationCallOrder[0]
    );
    expect(watch.isRunning()).toBe(false);
  });

  it('dispose() stops an in-flight start before enable() and blocks later operations', async () => {
    const { watch, bridge, getPermissionStatus } = makeWatch();
    let grant!: (value: unknown) => void;
    getPermissionStatus.mockReturnValueOnce(
      new Promise((resolve) => (grant = resolve))
    );

    const start = watch.ensureStarted();
    await vi.waitFor(() => expect(getPermissionStatus).toHaveBeenCalled());
    watch.dispose();
    grant({ success: true, data: { status: 'authorized' } });

    expect(await start).toBe(false);
    expect(await watch.ensureStarted()).toBe(false);
    expect(bridge.enable).not.toHaveBeenCalled();
  });

  it('dispose() leaves a running watch to the bridge teardown', async () => {
    const { watch, bridge } = makeWatch();
    await watch.ensureStarted();

    watch.dispose();
    await watch.stop('CONSENT_REQUIRED');

    expect(bridge.stopWatching).not.toHaveBeenCalled();
  });

  it('concurrent starts share one enable', async () => {
    const { watch, bridge } = makeWatch();

    const results = await Promise.all([
      watch.ensureStarted(),
      watch.ensureStarted(),
      watch.ensureStarted(),
    ]);

    expect(results).toEqual([true, true, true]);
    expect(bridge.enable).toHaveBeenCalledTimes(1);
  });
});

describe('isMacContactsConsentChange', () => {
  it('matches a mac_contacts Consent change, falling back to oldEntity', () => {
    expect(isMacContactsConsentChange(consentChange('mac_contacts'))).toBe(
      true
    );
    expect(
      isMacContactsConsentChange(
        consentChange('other', {
          operation: 'deleted',
          entity: undefined,
          oldEntity: {
            id: 'c1',
            type: 'Consent',
            properties: { integration_type: 'mac_contacts' },
          } as PluginEntityChange['oldEntity'],
        })
      )
    ).toBe(true);
  });

  it('ignores other integrations and other entity types', () => {
    expect(isMacContactsConsentChange(consentChange('gmail'))).toBe(false);
    expect(
      isMacContactsConsentChange(
        consentChange('mac_contacts', { entityType: 'AuditLog' })
      )
    ).toBe(false);
    expect(
      isMacContactsConsentChange(
        consentChange('mac_contacts', { entity: undefined })
      )
    ).toBe(false);
  });
});

describe('subscribeMacContactsConsentChanges', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function harness() {
    let listener: ((change: PluginEntityChange) => void) | null = null;
    const unsubscribe = vi.fn();
    const onEntityChange = vi.fn((l: (change: PluginEntityChange) => void) => {
      listener = l;
      return unsubscribe;
    });
    const onChange = vi.fn();
    const stop = subscribeMacContactsConsentChanges(onEntityChange, onChange);
    return {
      emit: (change: PluginEntityChange) => listener!(change),
      onChange,
      unsubscribe,
      stop,
    };
  }

  it('calls back once, after the settle delay, for a burst of mac_contacts writes', async () => {
    const { emit, onChange } = harness();

    emit(consentChange('mac_contacts'));
    await vi.advanceTimersByTimeAsync(CONSENT_CHANGE_SETTLE_MS - 1);
    emit(consentChange('mac_contacts'));
    await vi.advanceTimersByTimeAsync(CONSENT_CHANGE_SETTLE_MS - 1);
    expect(onChange).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('never calls back for other changes', async () => {
    const { emit, onChange } = harness();

    emit(consentChange('gmail'));
    await vi.advanceTimersByTimeAsync(CONSENT_CHANGE_SETTLE_MS);

    expect(onChange).not.toHaveBeenCalled();
  });

  it('unsubscribing cancels a pending call', async () => {
    const { emit, onChange, unsubscribe, stop } = harness();

    emit(consentChange('mac_contacts'));
    stop();
    await vi.advanceTimersByTimeAsync(CONSENT_CHANGE_SETTLE_MS);

    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});
