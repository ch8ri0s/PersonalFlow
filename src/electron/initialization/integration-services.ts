// SPDX-License-Identifier: EUPL-1.2
/**
 * Integration Services Initialization
 * Connector plugins (via PluginRegistry), Opik, PostHog.
 * AD-31: plugins on HIDDEN_SOURCES are registered but never loaded.
 */

import { logger } from '../../utils/logger';
// IDatabaseAccess was removed — callers pass MainDatabaseService but some
// constructors expect the legacy DatabaseService stub. Use a duck-typed
// alias so both satisfy the parameter without importing either concrete class.

type IDatabaseAccess = any;
import type { EntityService } from '../../services/kg/EntityService.types';
import type { RelationshipService } from '../../services/kg/RelationshipService.types';
import type { SearchService } from '../../services/kg/SearchService.types';
import type { SettingsService } from '../../services/kg/SettingsService';

import { OpikService } from '../../services/kg/integrations/OpikService';
import { PostHogService } from '../../services/kg/integrations/PostHogService';
import { buildAnalyticsContext } from '../analytics/analyticsContext';
import { NavigationTrackingService } from '../../services/kg/NavigationTrackingService';
import { TransactionManager } from '../../services/kg/TransactionManager';
import { NetworkStatusService } from '../../services/NetworkStatusService';
import { OfflineQueueService } from '../../services/OfflineQueueService';
import { OfflineQueueRepository } from '../../repositories/OfflineQueueRepository';
import { PluginRegistry } from '../../plugins/core/PluginRegistry';
import { HIDDEN_SOURCES } from '../../shared/hiddenSources';
import { createPluginContext } from '../../plugins/core/PluginContextFactory';
import { GmailPlugin } from '../../plugins/gmail/index';
import { LinkedInPlugin } from '../../plugins/linkedin/index';
import { AppleContactsPlugin } from '../../plugins/apple-contacts/index';
import { CalendarPlugin } from '../../plugins/calendar/index';
import { OutlookPlugin } from '../../plugins/outlook/index';
import { connectorRegistry } from '../../services/kg/integrations/connectors/ConnectorRegistry';
import { ipcHandlerFactory } from '../../electron/handlers/ipcHandlerFactory';
import { getSharedAuditLogService } from '../../electron/handlers/migrated/privacyHandlers';
import type { AISuggestionRepository } from '../../repositories/AISuggestionRepository';
import type { ActivityRegistryService } from '../../services/kg/orchestration/ActivityRegistryService';
import type {
  PluginContext,
  CaptureReconciliationAccess,
} from '../../plugins/core/types';
import type { ConsentService } from '../../services/kg/privacy/ConsentService';
import { ObservationRepository } from '../../repositories/ObservationRepository';
import {
  reconcileCapture,
  type CaptureContactData,
} from '../services/linkedinCaptureReconcile';
import {
  NOOP_GRAPH_CHANGE_PORT,
  type GraphChangePort,
} from '../../services/kg/graphChange/GraphChangePort';
import { buildContactSyncAccess } from './contactSyncWiring';
import { buildContactDedupPort } from './contactDedupWiring';
import { createStoredStateBlockingKeyService } from '../../services/kg/workflows/deduplication/blocking/createStoredStateBlockingKeyService';
import { startRelationshipScoreScheduler } from './relationship-score-wiring';
import keychain from '../../utils/keychain';
import { OAuthRedirectHandler } from '../oauth/OAuthRedirectHandler';
import { SecureConfigService } from '../../services/kg/SecureConfigService';
import {
  getOAuthCallbackPort,
  registerRouteHandler,
  unregisterRouteHandler,
} from '../oauthCallbackServer';

// Lazy reference to ContactWorkflowService — set after workflow init via setContactWorkflowService().
// LinkedIn plugin's onLoad captures a context with a getter that reads this variable.
let _lazyContactWorkflowService:
  | import('../../services/kg/workflows/ContactWorkflowService').ContactWorkflowService
  | null = null;

/**
 * Set the ContactWorkflowService reference for plugin contexts.
 * Called by ElectronAdapter after workflow initialization completes.
 */
export function setContactWorkflowService(
  svc: import('../../services/kg/workflows/ContactWorkflowService').ContactWorkflowService
): void {
  _lazyContactWorkflowService = svc;
}

/** True once the composition root has handed over the contact workflow. */
export function isHostComposed(): boolean {
  return _lazyContactWorkflowService !== null;
}

/**
 * Initialize integration services
 */
export async function initializeIntegrationServices(
  db: IDatabaseAccess,
  dependencies: {
    kgEntityService: EntityService;
    kgRelationshipService: RelationshipService;
    kgSearchService: SearchService;
    kgSettingsService: SettingsService;
    transactionManager: TransactionManager;
    suggestionRepository: AISuggestionRepository;
    activityRegistryService: ActivityRegistryService | null;
    consentService: ConsentService;
    /**
     * AD-28: handed to every plugin as `PluginContext.graphChangePort` and
     * to the host contact sync. Omitted → the no-op port.
     */
    graphChangePort?: GraphChangePort;
  }
): Promise<{
  opikService: OpikService;
  postHogService: PostHogService;
  navigationTrackingService: NavigationTrackingService;
  networkStatusService: NetworkStatusService;
  offlineQueueService: OfflineQueueService;
  pluginRegistry: PluginRegistry;
}> {
  const {
    kgEntityService,
    kgRelationshipService,
    kgSearchService,
    kgSettingsService,
    transactionManager,
    suggestionRepository,
    activityRegistryService,
    consentService,
    graphChangePort = NOOP_GRAPH_CHANGE_PORT,
  } = dependencies;

  // --- Story 34.2/35.1/36.1: Gmail, LinkedIn, Apple Contacts all via PluginRegistry ---
  const opikService = new OpikService(kgEntityService, kgSettingsService, db);
  const postHogService = new PostHogService({
    default_super_properties: buildAnalyticsContext(),
  });

  const navigationTrackingService = new NavigationTrackingService(db);

  // --- Core services (NOT plugin candidates — stay here permanently) ---
  const networkStatusService = new NetworkStatusService();
  const offlineQueueService = new OfflineQueueService(networkStatusService, {
    repository: new OfflineQueueRepository(db),
  });

  await Promise.all([
    opikService.initialize(),
    navigationTrackingService.initialize(),
  ]);

  // Story 6-8: Start network monitoring and queue processing
  networkStatusService.start();
  offlineQueueService.start();

  // Story 11.2 / AD-19: relationship-strength scheduler (nightly pass +
  // debounced per-contact recompute). Failure to start must never block boot.
  startRelationshipScoreScheduler({ db }).catch((error: unknown) => {
    logger.warn('RelationshipScoreScheduler failed to start', {
      error: error instanceof Error ? error.message : String(error),
    });
  });

  // Story 34-2/35-1/36-1: Plugin registry. plugin.{name}.enabled (defaults to
  // true) controls loading — except for AD-31 hidden sources (Story 89.1),
  // which never load: no onLoad, so no scheduler, OAuth route, IPC channel or
  // startup backfill runs for them, whatever the stored setting says.
  const pluginRegistry = new PluginRegistry({ hidden: HIDDEN_SOURCES });
  pluginRegistry.register(new GmailPlugin());
  pluginRegistry.register(new LinkedInPlugin());
  pluginRegistry.register(new AppleContactsPlugin());
  pluginRegistry.register(new CalendarPlugin());
  pluginRegistry.register(new OutlookPlugin());

  let auditLogService:
    import('../../services/kg/privacy/AuditLogService').AuditLogService | null =
    null;
  try {
    const getAuditLog = getSharedAuditLogService();
    auditLogService = getAuditLog();
  } catch {
    // Privacy handlers not yet registered or AuditLogService not yet initialized —
    // plugins will receive null auditLogService. This is expected when
    // initializeIntegrationServices runs before registerHandlersWithFactory.
  }

  await pluginRegistry.loadAll((pluginName) =>
    buildElectronContext(pluginName, {
      kgEntityService,
      kgRelationshipService,
      kgSearchService,
      kgSettingsService,
      transactionManager,
      suggestionRepository,
      activityRegistryService,
      auditLogService,
      consentService,
      db,
      pluginRegistry,
      graphChangePort,
    })
  );

  const loadedPlugins = pluginRegistry
    .listPlugins()
    .filter((p) => p.status === 'loaded')
    .map((p) => p.name);
  logger.info(
    `Integration services initialized: plugins [${loadedPlugins.join(', ')}], Opik, PostHog, NavigationTracking, NetworkStatus, OfflineQueue, PluginRegistry`
  );

  return {
    opikService,
    postHogService,
    navigationTrackingService,
    networkStatusService,
    offlineQueueService,
    pluginRegistry,
  };
}

/**
 * Story 50.5 — build the `captureReconciler` capability: routes a
 * matched LinkedIn capture through the shared diff/apply reconciliation
 * engine. Extracted so `buildElectronContext` stays readable.
 */
function buildCaptureReconciler(deps: {
  kgEntityService: EntityService;
  kgRelationshipService: RelationshipService;
  suggestionRepository: AISuggestionRepository;
  transactionManager: TransactionManager;
  db: IDatabaseAccess;
}): CaptureReconciliationAccess {
  const observationRepository = new ObservationRepository(deps.db);
  return {
    // Applied fields are written through the entity / relationship facades,
    // which announce the contact (AD-28).
    reconcileCapture: (contactId, capture) =>
      reconcileCapture(contactId, capture as CaptureContactData, {
        entityService: deps.kgEntityService,
        relationService: deps.kgRelationshipService,
        observationRepository,
        transactionManager: deps.transactionManager,
        suggestionQueue: deps.suggestionRepository,
      }),
  };
}

/**
 * Story 54.5 — `ElectronAccess.onWindowFocus`: listen to Electron's
 * `browser-window-focus`. Electron is imported lazily (like the other
 * `electron` capabilities), so an unsubscribe called before the import
 * settles still prevents the listener from ever being attached.
 *
 * `isReady` holds focus events back until the host has finished composing:
 * the window exists (and can take focus) before the contact workflow is set,
 * and a focus-triggered sync in that gap would fail every contact creation.
 */
export function subscribeWindowFocus(
  callback: () => void,
  isReady: () => boolean = () => true
): () => void {
  let disposed = false;
  let detach: (() => void) | null = null;
  const listener = (): void => {
    if (!disposed && isReady()) callback();
  };
  void import('electron')
    .then(({ app }) => {
      if (disposed) return;
      app.on('browser-window-focus', listener);
      detach = () => app.removeListener('browser-window-focus', listener);
    })
    .catch((error: unknown) => {
      logger.warn('Window focus subscription unavailable', {
        error: error instanceof Error ? error.message : String(error),
      });
    });
  return () => {
    disposed = true;
    detach?.();
    detach = null;
  };
}

/**
 * Build an PluginContext for a plugin.
 * Extracted from initializeIntegrationServices for max-lines compliance.
 * Exported so tests can pin the host wiring (e.g. Story 54.2 `contactSync`).
 */
export function buildElectronContext(
  pluginName: string,
  deps: {
    kgEntityService: EntityService;
    kgRelationshipService: RelationshipService;
    kgSearchService: SearchService;
    kgSettingsService: SettingsService;
    transactionManager: TransactionManager;
    suggestionRepository: AISuggestionRepository;
    activityRegistryService: ActivityRegistryService | null;
    auditLogService:
      | import('../../services/kg/privacy/AuditLogService').AuditLogService
      | null;
    consentService: ConsentService;
    db: IDatabaseAccess;
    pluginRegistry: PluginRegistry;
    /** AD-28: the host port; plugins receive it, never construct one. */
    graphChangePort?: GraphChangePort;
  }
): PluginContext {
  const graphChangePort = deps.graphChangePort ?? NOOP_GRAPH_CHANGE_PORT;
  const baseContext = createPluginContext(pluginName, {
    entityService: deps.kgEntityService,
    relationshipService: deps.kgRelationshipService,
    searchService: deps.kgSearchService,
    settingsService: deps.kgSettingsService,
    transactionManager: deps.transactionManager,
  });
  // Resolved on first use: constructing the handler registers the custom
  // OAuth scheme and its open-url listener, which only the OAuth plugins
  // (all hidden sources, AD-31) need — so no callback route exists unless one
  // of them actually starts a flow.
  const oauthHandler = (): OAuthRedirectHandler =>
    OAuthRedirectHandler.getInstance();
  const secureConfigService = new SecureConfigService(deps.db);
  return {
    ...baseContext,
    ipcFactory: ipcHandlerFactory,
    settingsService: deps.kgSettingsService,
    suggestionRepository: deps.suggestionRepository,
    auditLogService: deps.auditLogService,
    consentService: deps.consentService,
    activityRegistryService: deps.activityRegistryService,
    db: deps.db as any,
    connectorRegistry,
    secureStorage: keychain,
    captureReconciler: buildCaptureReconciler({
      kgEntityService: deps.kgEntityService,
      kgRelationshipService: deps.kgRelationshipService,
      suggestionRepository: deps.suggestionRepository,
      transactionManager: deps.transactionManager,
      db: deps.db,
    }),
    // Story 54.2 — the host-composed contact sync engine, bound to the
    // plugin's own provenance connector (null for every other plugin).
    contactSync: buildContactSyncAccess(pluginName, {
      db: deps.db,
      getContactWorkflow: () => _lazyContactWorkflowService,
      graphChangePort,
    }),
    // DW-282 — the host duplicate check for contacts a plugin creates
    // outside the contact facade (null for every other plugin).
    // DW-302: it also re-keys existing contacts the plugin updated.
    contactDedup: buildContactDedupPort(pluginName, {
      graphChangePort,
      blockingKeyService: createStoredStateBlockingKeyService(deps.db),
    }),
    graphChangePort,
    get contactWorkflowService() {
      if (!_lazyContactWorkflowService) {
        throw new Error(
          'ContactWorkflowService not yet initialized — plugins must not call this during onLoad. ' +
            'It is available only after ElectronAdapter completes workflow init.'
        );
      }
      return _lazyContactWorkflowService;
    },
    oauth: {
      startLoopbackServer: (config) =>
        oauthHandler().startLoopbackServer({
          ...config,
          host: config.host as '127.0.0.1' | '[::1]',
        }),
      registerCallback: (state, handler) =>
        oauthHandler().registerCallback(state, handler),
      unregisterCallback: (state) => oauthHandler().unregisterCallback(state),
      stopLoopbackServer: () => oauthHandler().stopLoopbackServer(),
      registerLinkedinImportHandler: (handler) =>
        oauthHandler().registerLinkedinImportHandler(handler),
      clearLinkedinImportHandler: () =>
        oauthHandler().clearLinkedinImportHandler(),
    },
    httpServer: {
      getPort: () => getOAuthCallbackPort(),
      registerRoutes: (prefix, handler) =>
        registerRouteHandler(prefix, handler),
      unregisterRoutes: (prefix) => unregisterRouteHandler(prefix),
    },
    electron: {
      openExternalUrl: async (url) => {
        const { shell } = await import('electron');
        await shell.openExternal(url);
      },
      openPath: async (path) => {
        const { shell } = await import('electron');
        return shell.openPath(path);
      },
      getResourcePath: async (...segments) => {
        const { app } = await import('electron');
        const pathMod = await import('node:path');
        const basePath = app.isPackaged
          ? process.resourcesPath
          : app.getAppPath();
        return pathMod.join(basePath, ...segments);
      },
      sendToRenderer: async (channel, data) => {
        const { BrowserWindow: BW } = await import('electron');
        const win = BW.getAllWindows()[0];
        if (win && !win.isDestroyed()) {
          win.webContents.send(channel, data);
        }
      },
      onWindowFocus: (callback) =>
        subscribeWindowFocus(callback, isHostComposed),
    },
    secureConfig: {
      getOAuthCredential: async (provider, key) => {
        const result = await secureConfigService.getOAuthCredential(
          provider,
          key as Parameters<typeof secureConfigService.getOAuthCredential>[1]
        );
        return result ?? undefined;
      },
    },
  };
}
