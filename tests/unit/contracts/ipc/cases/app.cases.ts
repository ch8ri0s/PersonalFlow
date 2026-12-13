// SPDX-License-Identifier: EUPL-1.2
/**
 * App-level families: records / views / attributes, tasks, export, bulk
 * import, sync conflicts, activity, version, analytics, kg change feed,
 * connectors, local AI, system and app status.
 */
import {
  activityDirectClient,
  aiClient,
  analyticsClient,
  appClient,
  attributeClient,
  attributeValueClient,
  bulkImportClient,
  connectorClient,
  exportClient,
  gmailScanClient,
  historyClient,
  kgChangeClient,
  recordsClient,
  syncConflictClient,
  systemClient,
  taskClient,
  versionDirectClient,
  viewClient,
} from '../../../../../src/renderer/src/ipc/clients';
import type { ViewConfigInput } from '../../../../../src/renderer/src/ipc/operations/recordsOperations';
import { viaClient, viaKg, type ContractCase } from '../contract';
import { email, id, isoDate, text } from '../sentinels';

const R = 'src/renderer/src/components/records';
const BI = 'src/renderer/src/components/BulkImport/hooks';
const ACT = 'src/renderer/src/hooks/activity/useActivityCenter.ts';
const CONN = 'src/renderer/src/hooks/app/useConnectors.ts';

/**
 * Stub storage holds no attribute, contact or view, so handlers that look the
 * payload's ids up refuse with these exact messages after the schema passed.
 */
const UNKNOWN_ATTR = 'Invalid filter: unknown attribute';

/** A view config exercising a builtin and an attribute field ref plus sorts. */
function viewConfig(): ViewConfigInput {
  return {
    filter: {
      op: 'and',
      children: [
        {
          field: { kind: 'builtin', name: 'name' },
          operator: 'contains',
          value: text('needle'),
        },
        {
          field: { kind: 'attr', attributeId: id() },
          operator: 'eq',
          value: text('val'),
        },
      ],
    },
    sorts: [
      {
        field: { kind: 'builtin', name: 'last_interaction_at' },
        direction: 'desc',
      },
    ],
    columns: [id()],
  };
}

/** Display-only mapping fields the import schemas don't need. */
/**
 * Mapping-row keys the bulk-import schemas strip, each checked against the
 * handlers that receive the rows (configure-mapping, validate, execute,
 * detect-duplicates).
 */
const MAPPING_UNREAD_KEYS = {
  'mappings[].confidence':
    'auto-detect score for the mapping table. validate/execute never read it; configure-mapping hands it to BulkImportCSV.saveColumnMappings, which copies it onto a ColumnMapping entity, so the strip stores it as undefined. Nothing reads ColumnMapping entities back (write-only), so no user-visible effect',
  'mappings[].sample_values':
    'preview cells for the mapping table. No handler reads them: validate, execute and detect-duplicates re-parse the rows from the session CSV, and saveColumnMappings does not copy them',
};

/** Mapping rows exactly as ImportContacts holds them (ColumnMapping[]); the
 * second is a column the user set to "don't import" (null). */
function columnMappings() {
  return [
    {
      csvColumnName: text('col'),
      mappedToField: 'first_name',
      confidence: 0.9,
      sampleValues: [text('sample')],
    },
    {
      csvColumnName: text('col'),
      mappedToField: null,
      confidence: 0,
      sampleValues: [],
    },
  ];
}

/** `window.kg.invoke('analytics:<m>', payload)` — the raw-bridge sites. */
function analytics(method: string, source: string, payload: unknown = {}) {
  const channel = `analytics:${method}`;
  return viaKg(
    { channel, label: 'kg.invoke', site: `kg.invoke:${channel}`, source },
    'invoke',
    channel,
    payload
  );
}

export function appCases(): ContractCase[] {
  const g = (channel: string, site: string, source: string) => ({
    channel,
    site,
    source,
  });
  return [
    // ── records / views / attributes ───────────────────────────────────
    viaClient(
      g(
        'kg:attribute:create',
        'attributeClient.create',
        `${R}/CreateAttributeModal.tsx:68`
      ),
      attributeClient.create,
      {
        target: { entityType: 'Contact' },
        title: text('title'),
        fieldType: 'select',
        options: [{ title: text('opt') }, { title: text('opt'), color: 'red' }],
      }
    ),
    viaClient(
      g('kg:attribute:list', 'attributeClient.list', `${R}/recordHooks.ts:44`),
      attributeClient.list,
      { entityType: 'Contact' }
    ),
    viaClient(
      g('kg:records:query', 'recordsClient.query', `${R}/recordHooks.ts:73`),
      recordsClient.query,
      {
        entityType: 'Contact',
        viewConfig: {
          filter: {
            field: { kind: 'builtin', name: 'id' },
            operator: 'in',
            value: [id(), id()],
          },
        },
      }
    ),
    viaClient(
      {
        ...g(
          'kg:records:query',
          'recordsClient.query',
          `${R}/recordHooks.ts:141`
        ),
        label: 'saved view',
        businessRefusal: UNKNOWN_ATTR,
      },
      recordsClient.query,
      { entityType: 'Contact', viewConfig: viewConfig(), limit: 50, offset: 0 }
    ),
    viaClient(
      {
        ...g(
          'kg:attribute:value:set',
          'attributeValueClient.set',
          `${R}/recordHooks.ts:99`
        ),
        businessRefusal: 'Values can only be set on a current contact',
      },
      attributeValueClient.set,
      { entityId: id(), values: { [id()]: text('value') } }
    ),
    viaClient(
      g('kg:view:list', 'viewClient.list', `${R}/recordHooks.ts:182`),
      viewClient.list,
      { entityType: 'Contact' }
    ),
    viaClient(
      {
        ...g('kg:view:create', 'viewClient.create', `${R}/recordHooks.ts:192`),
        businessRefusal: UNKNOWN_ATTR,
      },
      viewClient.create,
      { entityType: 'Contact', name: text('view'), config: viewConfig() }
    ),
    viaClient(
      {
        ...g('kg:view:update', 'viewClient.update', `${R}/recordHooks.ts:201`),
        businessRefusal: 'Unknown view',
      },
      viewClient.update,
      { id: id(), patch: { config: viewConfig() } }
    ),

    // ── tasks ─────────────────────────────────────────────────────────
    viaClient(
      g(
        'kg:task:create',
        'taskClient.create',
        'src/renderer/src/components/tasks/TaskComposerDialog.tsx:97'
      ),
      taskClient.create,
      {
        content: text('task'),
        dueAt: 1767225600123,
        dueHasTime: true,
        recordIds: [id()],
      }
    ),
    viaClient(
      g(
        'kg:task:parseDue',
        'taskClient.parseDue',
        'src/renderer/src/components/tasks/useDueParse.ts:34'
      ),
      taskClient.parseDue,
      { text: text('due'), now: 1767225600123, tz: 'Europe/Zurich' }
    ),
    viaClient(
      g(
        'kg:task:list',
        'taskClient.list',
        'src/renderer/src/hooks/domain/useTasks.ts:51'
      ),
      taskClient.list,
      { recordId: id(), includeCompleted: true, tz: 'Europe/Zurich' }
    ),
    viaClient(
      g(
        'kg:task:update',
        'taskClient.update',
        'src/renderer/src/hooks/domain/useTasks.ts:101'
      ),
      taskClient.update,
      { id: id(), patch: { completed: true } }
    ),
    viaClient(
      g(
        'kg:task:delete',
        'taskClient.delete',
        'src/renderer/src/hooks/domain/useTasks.ts:110'
      ),
      taskClient.delete,
      { id: id() }
    ),

    // ── export ────────────────────────────────────────────────────────
    viaClient(
      g(
        'export:getFields',
        'exportClient.getFields',
        'src/renderer/src/hooks/export/useExport.ts:46'
      ),
      exportClient.getFields,
      {}
    ),
    viaClient(
      g(
        'export:toVCard',
        'exportClient.toVCard',
        'src/renderer/src/hooks/export/useExport.ts:101'
      ),
      exportClient.toVCard,
      { contactIds: [id(), id()] }
    ),
    viaClient(
      g(
        'export:toCsv',
        'exportClient.toCsv',
        'src/renderer/src/hooks/export/useExport.ts:105'
      ),
      exportClient.toCsv,
      { contactIds: [id()], selectedFields: ['first_name', 'email'] }
    ),

    // ── bulk import ───────────────────────────────────────────────────
    viaClient(
      g(
        'bulk-import:upload-csv',
        'bulkImportClient.upload-csv',
        `${BI}/useCsvImportWizard.ts:74`
      ),
      bulkImportClient['upload-csv'],
      { fileContent: text('csv'), fileName: text('file'), maxPreviewRows: 5 }
    ),
    viaClient(
      {
        ...g(
          'bulk-import:configure-mapping',
          'bulkImportClient.configure-mapping',
          `${BI}/useCsvImportWizard.ts:103`
        ),
        allowStripped: MAPPING_UNREAD_KEYS,
      },

      bulkImportClient['configure-mapping'],
      { sessionId: id(), mappings: columnMappings() }
    ),
    viaClient(
      {
        ...g(
          'bulk-import:validate',
          'bulkImportClient.validate',
          `${BI}/useCsvValidationStep.ts:27`
        ),
        allowStripped: MAPPING_UNREAD_KEYS,
      },

      bulkImportClient.validate,
      { sessionId: id(), mappings: columnMappings(), checkDuplicates: true }
    ),
    viaClient(
      {
        ...g(
          'bulk-import:execute',
          'bulkImportClient.execute',
          `${BI}/useImportExecution.ts:115`
        ),
        allowStripped: MAPPING_UNREAD_KEYS,
      },

      bulkImportClient.execute,
      {
        sessionId: id(),
        mappings: columnMappings(),
        importOptions: {
          duplicate_handling: 'skip',
          create_companies: true,
          user_id: id(),
        },
      }
    ),
    viaClient(
      {
        ...g(
          'bulk-import:detect-duplicates',
          'bulkImportClient.detect-duplicates',
          `${BI}/useCsvValidationStep.ts:47`
        ),
        allowStripped: MAPPING_UNREAD_KEYS,
      },
      bulkImportClient['detect-duplicates'],
      { sessionId: id(), mappings: columnMappings() }
    ),
    viaClient(
      g(
        'bulk-import:cancel-import',
        'bulkImportClient.cancel-import',
        `${BI}/useImportExecution.ts:145`
      ),
      bulkImportClient['cancel-import'],
      { sessionId: id() }
    ),
    viaClient(
      {
        ...g(
          'bulk-import:get-history',
          'bulkImportClient.get-history',
          `${BI}/useImportHistory.ts:49`
        ),
      },
      bulkImportClient['get-history'],
      { status: 'completed', limit: 50 }
    ),
    viaClient(
      g(
        'bulk-import:get-progress',
        'bulkImportClient.get-progress',
        `${BI}/useImportProgress.ts:33`
      ),
      bulkImportClient['get-progress'],
      { sessionId: id() }
    ),
    viaClient(
      {
        ...g(
          'bulk-import:generate-error-report',
          'bulkImportClient.generate-error-report',
          'src/renderer/src/components/BulkImport/hooks/requestErrorReport.ts:12'
        ),
      },
      bulkImportClient['generate-error-report'],
      {
        // The page sends no outputPath: main asks where to save the file.
        validationResult: {
          sessionId: id(),
          validCount: 1,
          errorCount: 1,
          duplicateCount: 0,
          errors: [
            {
              rowNumber: 2,
              fieldName: 'email',
              errorType: 'invalid_format',
              errorMessage: text('msg'),
            },
          ],
          validatedAt: isoDate(),
        },
      }
    ),
    viaClient(
      g(
        'bulk-import:auto-detect-mappings',
        'bulkImportClient.auto-detect-mappings',
        `${BI}/useColumnMapping.ts:39`
      ),
      bulkImportClient['auto-detect-mappings'],
      { csvColumns: [text('col'), text('col')] }
    ),
    viaClient(
      g(
        'bulk-import:import-vcard',
        'bulkImportClient.import-vcard',
        `${BI}/useVCardImport.ts:62`
      ),
      bulkImportClient['import-vcard'],
      {
        files: [{ name: text('vcf'), contentBase64: 'QkVHSU46VkNBUkQ=' }],
        duplicateHandling: 'update',
      }
    ),

    // ── sync conflicts ────────────────────────────────────────────────
    viaClient(
      g(
        'kg:sync:conflict:listOpen',
        'syncConflictClient.listOpen',
        'src/renderer/src/hooks/sync/useSyncConflicts.ts:40'
      ),
      syncConflictClient.listOpen
    ),
    viaClient(
      g(
        'kg:sync:conflict:resolve',
        'syncConflictClient.resolve',
        'src/renderer/src/hooks/sync/useSyncConflicts.ts:64'
      ),
      syncConflictClient.resolve,
      { conflictId: id(), perFieldChoices: { email: 'local', phone: 'remote' } }
    ),

    // ── activity (window.kg.activity) ─────────────────────────────────
    viaClient(
      g('activity:getActive', 'activityDirectClient.getActive', `${ACT}:301`),
      activityDirectClient.getActive
    ),
    viaClient(
      g('activity:getRecent', 'activityDirectClient.getRecent', `${ACT}:302`),
      activityDirectClient.getRecent,
      {
        limit: 10,
      }
    ),
    viaClient(
      g('activity:cancel', 'activityDirectClient.cancel', `${ACT}:459`),
      activityDirectClient.cancel,
      {
        activityId: id(),
      }
    ),
    viaClient(
      g('activity:retry', 'activityDirectClient.retry', `${ACT}:465`),
      activityDirectClient.retry,
      {
        activityId: id(),
      }
    ),

    // ── version (window.kg.version) ───────────────────────────────────
    viaClient(
      g(
        'version:check',
        'versionDirectClient.check',
        'src/renderer/src/components/settings/panels/GeneralSettingsPanel.tsx:108'
      ),
      versionDirectClient.check
    ),
    viaClient(
      g(
        'version:openReleases',
        'versionDirectClient.openReleases',
        'src/renderer/src/components/UpdateNotification.tsx:47'
      ),
      versionDirectClient.openReleases
    ),
    viaClient(
      g(
        'version:download',
        'versionDirectClient.download',
        'src/renderer/src/hooks/app/useUpdateNotification.ts:89'
      ),
      versionDirectClient.download
    ),
    viaClient(
      g(
        'version:install',
        'versionDirectClient.install',
        'src/renderer/src/hooks/app/useUpdateNotification.ts:105'
      ),
      versionDirectClient.install
    ),

    // ── analytics ─────────────────────────────────────────────────────
    viaClient(
      g(
        'analytics:track',
        'analyticsClient.track',
        'src/renderer/src/utils/analytics.ts:16'
      ),
      analyticsClient.track,
      { event: text('event'), properties: { count: 3, source: text('source') } }
    ),
    viaClient(
      g(
        'analytics:page',
        'analyticsClient.page',
        'src/renderer/src/utils/analytics.ts:37'
      ),
      analyticsClient.page,
      { page: text('page'), properties: { from: text('from') } }
    ),
    viaClient(
      g(
        'analytics:flush',
        'analyticsClient.flush',
        'src/renderer/src/utils/analytics.ts:51'
      ),
      analyticsClient.flush
    ),
    viaClient(
      g(
        'analytics:getStatus',
        'analyticsClient.getStatus',
        'src/renderer/src/utils/api.ts:58'
      ),
      analyticsClient.getStatus,
      {}
    ),

    // ── kg change feed (integrationConfig: no transform) ──────────────
    viaClient(
      g(
        'kg:subscribe',
        'kgChangeClient.subscribe',
        'src/renderer/src/services/unifiedData/UnifiedDataSubscriptionManager.ts:185'
      ),
      kgChangeClient.subscribe,
      { entityType: 'Contact', subscriberId: text('subscriber') }
    ),
    viaClient(
      g(
        'kg:unsubscribe',
        'kgChangeClient.unsubscribe',
        'src/renderer/src/services/unifiedData/UnifiedDataSubscriptionManager.ts:215'
      ),
      kgChangeClient.unsubscribe,
      { entityType: 'Contact', subscriberId: text('subscriber') }
    ),

    // ── connectors / gmail scan (integrationConfig: no transform) ─────
    viaClient(
      g(
        'connector:get-recent-syncs',
        'connectorClient.get-recent-syncs',
        'src/renderer/src/components/settings/panels/IntegrationDetailDialog.tsx:99'
      ),
      connectorClient['get-recent-syncs'],
      { name: 'gmail', limit: 10 }
    ),
    viaClient(
      g(
        'connector:is-authenticated',
        'connectorClient.is-authenticated',
        `${CONN}:156`
      ),
      connectorClient['is-authenticated'],
      { name: 'gmail', integrationId: id() }
    ),
    viaClient(
      g(
        'connector:get-analytics',
        'connectorClient.get-analytics',
        `${CONN}:191`
      ),
      connectorClient['get-analytics'],
      { name: 'gmail' }
    ),
    viaClient(
      g(
        'connector:test-connection',
        'connectorClient.test-connection',
        `${CONN}:355`
      ),
      connectorClient['test-connection'],
      { name: 'gmail', integrationId: id() }
    ),

    // ── ai / system / app ─────────────────────────────────────────────
    viaClient(
      g(
        'ai:getLocalAIStatus',
        'aiClient.getLocalAIStatus',
        'src/renderer/src/components/AIAssistant/hooks/chatLocalAiReply.ts:22'
      ),
      aiClient.getLocalAIStatus
    ),
    viaClient(
      g(
        'ai:adoptFoundLocalModel',
        'aiClient.adoptFoundLocalModel',
        'src/renderer/src/components/ai/localAIGuide/useLocalAIGuideStatus.ts:150'
      ),
      aiClient.adoptFoundLocalModel,
      { model: 'llama3.2:3b' }
    ),
    viaClient(
      g(
        'ai:getLocalModelChoices',
        'aiClient.getLocalModelChoices',
        'src/renderer/src/hooks/ai/useLocalModelChoices.ts:82'
      ),
      aiClient.getLocalModelChoices
    ),
    viaClient(
      g(
        'ai:setLocalModel',
        'aiClient.setLocalModel',
        'src/renderer/src/hooks/ai/useLocalModelChoices.ts:123'
      ),
      aiClient.setLocalModel,
      { model: 'qwen3.5:9b-q4_K_M' }
    ),
    viaClient(
      g(
        'system:openExternal',
        'systemClient.openExternal',
        'src/renderer/src/components/ContactMethods/ContactMethodsList.tsx:133'
      ),
      systemClient.openExternal,
      { url: `mailto:${email()}` }
    ),
    viaClient(
      {
        ...g(
          'system:openExternal',
          'systemClient.openExternal',
          'src/renderer/src/components/FeedbackWidget.tsx:24'
        ),
        label: 'https',
      },
      systemClient.openExternal,
      // FeedbackWidget's real destination: the allowlist is part of the contract.
      {
        url: 'https://github.com/ch8ri0s/PersonalFlow/issues/new?template=alpha-feedback.md&labels=alpha-feedback',
      }
    ),
    viaClient(
      {
        ...g(
          'system:openExternal',
          'systemClient.openExternal',
          'src/renderer/src/components/UpdateNotification.tsx:59'
        ),
        label: 'update download fallback',
      },
      systemClient.openExternal,
      // The download page UpdateNotification falls back to when
      // version:openReleases fails: www.personalflow.ai is on the allowlist.
      { url: 'https://www.personalflow.ai/download/mac' }
    ),
    viaClient(
      g(
        'app:getNetworkStatus',
        'appClient.getNetworkStatus',
        'src/renderer/src/hooks/useNetworkStatus.ts:41'
      ),
      appClient.getNetworkStatus
    ),
    viaClient(
      g(
        'kg:history:field',
        'historyClient.field',
        `${R}/FieldHistoryDialog.tsx:56`
      ),
      historyClient.field,
      { entityId: id(), field: `attr:${id()}` }
    ),
    viaClient(
      g(
        'version:getInfo',
        'versionDirectClient.getInfo',
        'src/renderer/src/components/settings/panels/GeneralSettingsPanel.tsx:93'
      ),
      versionDirectClient.getInfo
    ),
    // AnalyticsService (live: tables, settings, companies) uses the raw bridge.
    analytics('track', 'src/renderer/src/services/AnalyticsService.ts:33', {
      event: text('event'),
      properties: {
        component: 'contact_intelligence_panel',
        timestamp: isoDate(),
      },
    }),
    analytics('page', 'src/renderer/src/services/AnalyticsService.ts:45', {
      page: text('page'),
      properties: { from: text('from') },
    }),
    analytics('flush', 'src/renderer/src/services/AnalyticsService.ts:54'),
    analytics('getStatus', 'src/renderer/src/services/AnalyticsService.ts:112'),
  ];
}
