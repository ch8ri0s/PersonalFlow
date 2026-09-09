// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';

// Constructor spies: the bridge must build RelationshipInferenceService with
// the HOST audit instance (electron.privacy.auditLogService) and must never
// construct an AuditLogService of its own.
const relationshipInferenceCtor = vi.hoisted(() => vi.fn());
const auditLogServiceCtor = vi.hoisted(() => vi.fn());

vi.mock(
  '../../../../src/services/kg/relationship/RelationshipInferenceService',
  () => ({
    RelationshipInferenceService: class MockRelationshipInferenceService {
      constructor(deps: unknown) {
        relationshipInferenceCtor(deps);
      }
    },
  })
);

vi.mock('../../../../src/services/kg/privacy/AuditLogService', () => ({
  AuditLogService: class MockAuditLogService {
    constructor(...args: unknown[]) {
      auditLogServiceCtor(...args);
    }
  },
}));

import { toLegacyServices } from '../../../../src/core/composition/legacyBridge';
import type { ElectronServices } from '../../../../src/core/composition/types';

// ---------------------------------------------------------------------------
// Mock ElectronServices — each leaf is a unique symbol so we can assert
// identity equality (the bridge must not transform or wrap values).
// ---------------------------------------------------------------------------

const mockDb = { __mock: 'db' } as any;
const mockRepositoryManager = {
  __mock: 'repositoryManager',
  getContactSourceRecordRepository: () => ({
    __mock: 'contactSourceRecordRepo',
  }),
  getFieldPinRepository: () => ({ __mock: 'fieldPinRepo' }),
} as any;
const mockValidationService = { __mock: 'validationService' } as any;

const mockEntityService = { __mock: 'entityService' } as any;
const mockRelationshipService = { __mock: 'relationshipService' } as any;
const mockSearchService = { __mock: 'searchService' } as any;

const mockWorkflowService = { __mock: 'workflowService' } as any;
const mockEntityMergeService = { __mock: 'entityMergeService' } as any;
const mockContactWorkflowService = { __mock: 'contactWorkflowService' } as any;
const mockContactRelationService = { __mock: 'contactRelationService' } as any;
const mockDuplicateReviewService = { __mock: 'duplicateReviewService' } as any;
const mockDuplicatesFacade = { __mock: 'duplicatesFacade' } as any;
const mockDeduplicationService = { __mock: 'deduplicationService' } as any;
const mockContactHydrationService = {
  __mock: 'contactHydrationService',
} as any;

const mockIntelligenceService = { __mock: 'intelligenceService' } as any;
const mockLlmRegistry = { __mock: 'llmRegistry' } as any;

const mockSettingsService = { __mock: 'settingsService' } as any;
const mockUserService = { __mock: 'userService' } as any;

const mockLinkedinService = { __mock: 'linkedinService' } as any;
const mockOpikService = { __mock: 'opikService' } as any;
const mockPostHogService = { __mock: 'postHogService' } as any;
const mockAppleSyncService = { __mock: 'appleSyncService' } as any;
const mockWriteBackQueueService = { __mock: 'writeBackQueueService' } as any;
const mockConflictDetectionService = {
  __mock: 'conflictDetectionService',
} as any;
const mockNavigationTrackingService = {
  __mock: 'navigationTrackingService',
} as any;
const mockNetworkStatusService = { __mock: 'networkStatusService' } as any;
const mockOfflineQueueService = { __mock: 'offlineQueueService' } as any;
const mockAutoSyncScheduler = { __mock: 'autoSyncScheduler' } as any;
const mockPluginRegistry = { __mock: 'pluginRegistry' } as any;

const mockCsvParserService = { __mock: 'csvParserService' } as any;
const mockColumnMappingService = { __mock: 'columnMappingService' } as any;
const mockDuplicateDetectionService = {
  __mock: 'duplicateDetectionService',
} as any;
const mockBulkImportService = { __mock: 'bulkImportService' } as any;

const mockNoteFileService = { __mock: 'noteFileService' } as any;
const mockActivityRegistryService = {
  __mock: 'activityRegistryService',
} as any;
const mockConnectorAnalytics = { __mock: 'connectorAnalytics' } as any;
const mockSuggestionRepository = { __mock: 'suggestionRepository' } as any;
const mockConsentService = { __mock: 'consentService' } as any;
const mockAuditLogService = { __mock: 'auditLogService' } as any;
const mockSecureConfigService = { __mock: 'secureConfigService' } as any;

const mockElectronServices: ElectronServices = {
  infrastructure: {
    db: mockDb,
    transactionManager: { __mock: 'transactionManager' } as any,
    validationService: mockValidationService,
    repositoryManager: mockRepositoryManager,
    htmlParserService: { __mock: 'htmlParserService' } as any,
    structuredOutputValidator: { __mock: 'structuredOutputValidator' } as any,
  },
  kgCore: {
    entityService: mockEntityService,
    relationshipService: mockRelationshipService,
    searchService: mockSearchService,
  },
  workflows: {
    workflowService: mockWorkflowService,
    entityMergeService: mockEntityMergeService,
    contactWorkflowService: mockContactWorkflowService,
    contactRelationService: mockContactRelationService,
    duplicateReviewService: mockDuplicateReviewService,
    duplicatesFacade: mockDuplicatesFacade,
    deduplicationService: mockDeduplicationService,
    contactHydrationService: mockContactHydrationService,
  },
  userSettings: {
    settingsService: mockSettingsService,
    userService: mockUserService,
    userEmailService: { __mock: 'userEmailService' } as any,
  },
  intelligence: {
    intelligenceService: mockIntelligenceService,
    transformersService: { __mock: 'transformersService' } as any,
    aiProviderManager: { __mock: 'aiProviderManager' } as any,
    entityEmbeddingService: { __mock: 'entityEmbeddingService' } as any,
    llmRegistry: mockLlmRegistry,
  },
  integrations: {
    linkedinService: mockLinkedinService,
    opikService: mockOpikService,
    postHogService: mockPostHogService,
    appleSyncService: mockAppleSyncService,
    writeBackQueueService: mockWriteBackQueueService,
    conflictDetectionService: mockConflictDetectionService,
    navigationTrackingService: mockNavigationTrackingService,
    networkStatusService: mockNetworkStatusService,
    offlineQueueService: mockOfflineQueueService,
    autoSyncScheduler: mockAutoSyncScheduler,
    pluginRegistry: mockPluginRegistry,
  },
  csvImport: {
    csvParserService: mockCsvParserService,
    columnMappingService: mockColumnMappingService,
    duplicateDetectionService: mockDuplicateDetectionService,
    bulkImportService: mockBulkImportService,
  },
  privacy: {
    consentService: mockConsentService,
    auditLogService: mockAuditLogService,
    secureConfigService: mockSecureConfigService,
  },
  noteFileService: mockNoteFileService,
  activityRegistryService: mockActivityRegistryService,
  connectorAnalytics: mockConnectorAnalytics,
  suggestionRepository: mockSuggestionRepository,
};

// ---------------------------------------------------------------------------

describe('toLegacyServices', () => {
  const legacy = toLegacyServices(mockElectronServices);

  describe('maps core KG services to flat bag', () => {
    it('maps db', () => {
      expect(legacy.db).toBe(mockDb);
    });

    it('maps repositoryManager', () => {
      expect(legacy.repositoryManager).toBe(mockRepositoryManager);
    });

    it('maps kgEntityService', () => {
      expect(legacy.kgEntityService).toBe(mockEntityService);
    });

    it('maps kgRelationshipService', () => {
      expect(legacy.kgRelationshipService).toBe(mockRelationshipService);
    });

    it('maps kgSearchService', () => {
      expect(legacy.kgSearchService).toBe(mockSearchService);
    });
  });

  describe('maps workflow services', () => {
    it('maps kgWorkflowService', () => {
      expect(legacy.kgWorkflowService).toBe(mockWorkflowService);
    });

    it('maps kgEntityMergeService', () => {
      expect(legacy.kgEntityMergeService).toBe(mockEntityMergeService);
    });

    it('maps kgContactWorkflowService', () => {
      expect(legacy.kgContactWorkflowService).toBe(mockContactWorkflowService);
    });

    it('maps kgContactRelationService', () => {
      expect(legacy.kgContactRelationService).toBe(mockContactRelationService);
    });

    it('maps kgDuplicateReviewService', () => {
      expect(legacy.kgDuplicateReviewService).toBe(mockDuplicateReviewService);
    });

    it('maps kgDuplicateDetectionService to the real DuplicateDetectionService instance (Epic A3.1 fix)', () => {
      // Previously this mapped to mockDeduplicationService, which hid an
      // API mismatch (runFullScan/getDuplicateSuggestions/checkSingleContact
      // do not exist on DeduplicationService). The legacy bridge now wires
      // the kg-prefixed key to electron.csvImport.duplicateDetectionService,
      // which is a real DuplicateDetectionService instance.
      expect(legacy.kgDuplicateDetectionService).toBe(
        mockDuplicateDetectionService
      );
    });

    it('maps contactHydrationService', () => {
      expect(legacy.contactHydrationService).toBe(mockContactHydrationService);
    });
  });

  describe('maps intelligence services', () => {
    it('maps kgIntelligenceService', () => {
      expect(legacy.kgIntelligenceService).toBe(mockIntelligenceService);
    });

    it('maps llmRegistry', () => {
      expect(legacy.llmRegistry).toBe(mockLlmRegistry);
    });
  });

  describe('maps integration services', () => {
    it('maps gmailService to null (managed by GmailPlugin)', () => {
      expect(legacy.gmailService).toBeNull();
    });

    it('maps gmailScanService to null (managed by GmailPlugin)', () => {
      expect(legacy.gmailScanService).toBeNull();
    });

    it('maps linkedInService to null (plugin-managed, Story 35.1)', () => {
      expect(legacy.linkedInService).toBeNull();
    });

    it('maps opikService', () => {
      expect(legacy.opikService).toBe(mockOpikService);
    });

    it('maps postHogAnalyticsService', () => {
      expect(legacy.postHogAnalyticsService).toBe(mockPostHogService);
    });

    it('maps host consentService', () => {
      expect(legacy.consentService).toBe(mockConsentService);
    });

    it('maps host auditLogService', () => {
      expect(legacy.auditLogService).toBe(mockAuditLogService);
    });

    it('maps host secureConfigService', () => {
      expect(legacy.secureConfigService).toBe(mockSecureConfigService);
    });

    it('maps appleSyncService to null (managed by AppleContactsPlugin)', () => {
      expect(legacy.appleSyncService).toBeNull();
    });

    it('maps writeBackQueueService to null (managed by AppleContactsPlugin)', () => {
      expect(legacy.writeBackQueueService).toBeNull();
    });

    it('maps conflictDetectionService to null (managed by AppleContactsPlugin)', () => {
      expect(legacy.conflictDetectionService).toBeNull();
    });

    it('maps navigationTrackingService', () => {
      expect(legacy.navigationTrackingService).toBe(
        mockNavigationTrackingService
      );
    });

    it('maps networkStatusService', () => {
      expect(legacy.networkStatusService).toBe(mockNetworkStatusService);
    });

    it('maps offlineQueueService', () => {
      expect(legacy.offlineQueueService).toBe(mockOfflineQueueService);
    });

    it('maps autoSyncScheduler to null (managed by AppleContactsPlugin)', () => {
      expect(legacy.autoSyncScheduler).toBeNull();
    });

    it('maps pluginRegistry', () => {
      expect(legacy.pluginRegistry).toBe(mockPluginRegistry);
    });

    it('maps connectorAnalytics', () => {
      expect(legacy.connectorAnalytics).toBe(mockConnectorAnalytics);
    });

    it('maps suggestionRepository', () => {
      expect(legacy.suggestionRepository).toBe(mockSuggestionRepository);
    });
  });

  describe('constructs RelationshipInferenceService with the host audit trail', () => {
    // The global setup clears mocks before every test, so the constructor
    // calls must be produced inside the test rather than read off the
    // module-level `legacy` bag built at collection time.
    it('passes the host auditLogService instance as auditService', () => {
      toLegacyServices(mockElectronServices);

      expect(relationshipInferenceCtor).toHaveBeenCalledTimes(1);

      const deps = relationshipInferenceCtor.mock.calls[0][0] as {
        relationshipService: unknown;
        entityService: unknown;
        suggestionRepo: unknown;
        auditService: unknown;
      };

      // Identity, not shape: inference writes must land on the same audit
      // instance the privacy handlers use (no freshly constructed one).
      expect(deps.auditService).toBe(mockAuditLogService);
      expect(deps.relationshipService).toBe(mockRelationshipService);
      expect(deps.entityService).toBe(mockEntityService);
      expect(deps.suggestionRepo).toBe(mockSuggestionRepository);
    });

    it('never constructs its own AuditLogService', () => {
      toLegacyServices(mockElectronServices);

      expect(auditLogServiceCtor).not.toHaveBeenCalled();
    });
  });

  describe('maps user and settings services', () => {
    it('maps kgSettingsService', () => {
      expect(legacy.kgSettingsService).toBe(mockSettingsService);
    });

    it('maps kgUserService', () => {
      expect(legacy.kgUserService).toBe(mockUserService);
    });

    it('maps settingsService (legacy alias)', () => {
      expect(legacy.settingsService).toBe(mockSettingsService);
    });

    it('maps userService (legacy alias)', () => {
      expect(legacy.userService).toBe(mockUserService);
    });
  });

  describe('maps CSV import services', () => {
    it('maps csvParserService', () => {
      expect(legacy.csvParserService).toBe(mockCsvParserService);
    });

    it('maps columnMappingService', () => {
      expect(legacy.columnMappingService).toBe(mockColumnMappingService);
    });

    it('maps duplicateDetectionService', () => {
      expect(legacy.duplicateDetectionService).toBe(
        mockDuplicateDetectionService
      );
    });

    it('maps bulkImportService', () => {
      expect(legacy.bulkImportService).toBe(mockBulkImportService);
    });

    it('maps validationService', () => {
      expect(legacy.validationService).toBe(mockValidationService);
    });
  });

  describe('maps activity and note services', () => {
    it('maps activityRegistryService', () => {
      expect(legacy.activityRegistryService).toBe(mockActivityRegistryService);
    });

    it('maps noteFileService', () => {
      expect(legacy.noteFileService).toBe(mockNoteFileService);
    });
  });

  describe('sets legacy aliases correctly', () => {
    it('sets entityService alias to kgEntityService', () => {
      expect(legacy.entityService).toBe(mockEntityService);
    });

    it('sets contactService to null (deprecated)', () => {
      expect(legacy.contactService).toBeNull();
    });

    it('sets analyticsService to null (deprecated)', () => {
      expect(legacy.analyticsService).toBeNull();
    });
  });

  describe('returns all keys with no undefined values', () => {
    it('has no undefined property values', () => {
      const undefinedKeys = Object.entries(legacy)
        .filter(([, value]) => value === undefined)
        .map(([key]) => key);
      expect(undefinedKeys).toEqual([]);
    });

    it('covers all Services interface keys', () => {
      const expectedKeys: string[] = [
        'db',
        'repositoryManager',
        'opikService',
        'llmRegistry',
        'kgEntityService',
        'kgRelationshipService',
        'kgSearchService',
        'kgIntelligenceService',
        'kgWorkflowService',
        'kgEntityMergeService',
        'kgContactWorkflowService',
        'kgContactRelationService',
        'kgDuplicateReviewService',
        'kgDuplicateDetectionService',
        'contactHydrationService',
        'kgSettingsService',
        'kgUserService',
        'kgUserEmailService',
        'csvParserService',
        'columnMappingService',
        'validationService',
        'duplicateDetectionService',
        'bulkImportService',
        'entityService',
        'appleSyncService',
        'autoSyncScheduler',
        'writeBackQueueService',
        'conflictDetectionService',
        'postHogAnalyticsService',
        'consentService',
        'auditLogService',
        'secureConfigService',
        'gmailService',
        'gmailScanService',
        'linkedInService',
        'analyticsService',
        'connectorAnalytics',
        'suggestionRepository',
        'navigationTrackingService',
        'networkStatusService',
        'offlineQueueService',
        'pluginRegistry',
        'activityRegistryService',
        'noteFileService',
        'contactService',
        'settingsService',
        'userService',
        'pluginRegistry',
      ];
      for (const key of expectedKeys) {
        expect(legacy).toHaveProperty(key);
      }
    });
  });
});
