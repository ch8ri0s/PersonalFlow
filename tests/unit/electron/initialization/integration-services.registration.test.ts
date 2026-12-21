// SPDX-License-Identifier: EUPL-1.2
/**
 * Production composition-root coverage for integration plugins.
 *
 * Plugin lifecycle suites prove each plugin works once constructed, but they
 * cannot detect a plugin being omitted from initializeIntegrationServices.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  registeredPluginNames: [] as string[],
  registryOptions: [] as unknown[],
  loadAll: vi.fn().mockResolvedValue(undefined),
  initializeOpik: vi.fn().mockResolvedValue(undefined),
  initializeNavigation: vi.fn().mockResolvedValue(undefined),
  startNetworkStatus: vi.fn(),
  startOfflineQueue: vi.fn(),
}));

vi.mock('../../../../src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('../../../../src/services/kg/integrations/OpikService', () => ({
  OpikService: class {
    initialize = mocks.initializeOpik;
  },
}));

vi.mock('../../../../src/services/kg/integrations/PostHogService', () => ({
  PostHogService: class {},
}));

vi.mock('../../../../src/services/kg/NavigationTrackingService', () => ({
  NavigationTrackingService: class {
    initialize = mocks.initializeNavigation;
  },
}));

vi.mock('../../../../src/services/NetworkStatusService', () => ({
  NetworkStatusService: class {
    start = mocks.startNetworkStatus;
  },
}));

vi.mock('../../../../src/services/OfflineQueueService', () => ({
  OfflineQueueService: class {
    start = mocks.startOfflineQueue;
  },
}));

vi.mock('../../../../src/repositories/OfflineQueueRepository', () => ({
  OfflineQueueRepository: class {},
}));

vi.mock('../../../../src/plugins/core/PluginRegistry', () => ({
  PluginRegistry: class {
    constructor(options?: unknown) {
      mocks.registryOptions.push(options);
    }

    register(plugin: { name: string }): void {
      mocks.registeredPluginNames.push(plugin.name);
    }

    loadAll = mocks.loadAll;

    listPlugins(): Array<{ name: string; status: string }> {
      return mocks.registeredPluginNames.map((name) => ({
        name,
        status: name === 'apple-contacts' ? 'loaded' : 'hidden',
      }));
    }
  },
}));

vi.mock('../../../../src/plugins/gmail/index', () => ({
  GmailPlugin: class {
    readonly name = 'gmail';
  },
}));

vi.mock('../../../../src/plugins/linkedin/index', () => ({
  LinkedInPlugin: class {
    readonly name = 'linkedin';
  },
}));

vi.mock('../../../../src/plugins/apple-contacts/index', () => ({
  AppleContactsPlugin: class {
    readonly name = 'apple-contacts';
  },
}));

vi.mock('../../../../src/plugins/calendar/index', () => ({
  CalendarPlugin: class {
    readonly name = 'calendar';
  },
}));

vi.mock('../../../../src/plugins/outlook/index', () => ({
  OutlookPlugin: class {
    readonly name = 'outlook';
  },
}));

vi.mock('../../../../src/electron/handlers/migrated/privacyHandlers', () => ({
  getSharedAuditLogService: () => () => null,
}));

import { initializeIntegrationServices } from '../../../../src/electron/initialization/integration-services';

describe('initializeIntegrationServices plugin registration', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.registeredPluginNames.length = 0;
    mocks.registryOptions.length = 0;
  });

  it('hands the registry the AD-31 hidden-sources list (Story 89.1)', async () => {
    const { HIDDEN_SOURCES } =
      await import('../../../../src/shared/hiddenSources');
    await initializeIntegrationServices({} as never, {
      kgEntityService: {} as never,
      kgRelationshipService: {} as never,
      kgSearchService: {} as never,
      kgSettingsService: {} as never,
      transactionManager: {} as never,
      suggestionRepository: {} as never,
      activityRegistryService: null,
      consentService: {} as never,
    });

    expect(mocks.registryOptions).toEqual([{ hidden: HIDDEN_SOURCES }]);
    expect(HIDDEN_SOURCES).toEqual([
      'gmail',
      'linkedin',
      'calendar',
      'outlook',
    ]);
  });

  it('registers Outlook in the production plugin inventory before loading plugins', async () => {
    await initializeIntegrationServices({} as never, {
      kgEntityService: {} as never,
      kgRelationshipService: {} as never,
      kgSearchService: {} as never,
      kgSettingsService: {} as never,
      transactionManager: {} as never,
      suggestionRepository: {} as never,
      activityRegistryService: null,
      consentService: {} as never,
    });

    expect(mocks.registeredPluginNames).toEqual([
      'gmail',
      'linkedin',
      'apple-contacts',
      'calendar',
      'outlook',
    ]);
    expect(mocks.loadAll).toHaveBeenCalledTimes(1);
  });
});
