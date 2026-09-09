import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Hoisted mock return values + mock fns (accessible inside vi.mock factories)
// ---------------------------------------------------------------------------
const {
  mockIntelligenceResult,
  mockIntegrationResult,
  mockWorkflowResult,
  mockCSVResult,
  mockInitIntelligence,
  mockInitIntegrations,
  mockInitWorkflows,
  mockInitCSV,
  constructedConsentServices,
  constructedAuditLogServices,
} = vi.hoisted(() => {
  const mockIntelligenceResult = {
    kgIntelligenceService: { id: 'intelligenceService' },
    transformersService: { id: 'transformersService' },
    aiProviderManager: { id: 'aiProviderManager' },
    entityEmbeddingService: { id: 'entityEmbeddingService' },
    llmRegistry: null,
  };

  const mockIntegrationResult = {
    gmailService: { id: 'gmail' },
    gmailScanService: { id: 'gmailScan' },
    linkedinService: { id: 'linkedin' },
    opikService: { id: 'opik' },
    postHogService: { id: 'postHog' },
    appleSyncService: { id: 'appleSync' },
    macContactsChangeService: { id: 'macContacts' },
    writeBackQueueService: { id: 'writeBack' },
    conflictDetectionService: { id: 'conflict' },
    navigationTrackingService: { id: 'navTracking' },
    networkStatusService: { id: 'networkStatus' },
    offlineQueueService: { id: 'offlineQueue' },
    autoSyncScheduler: { id: 'autoSync' },
  };

  const mockWorkflowResult = {
    kgWorkflowService: { id: 'workflowService' },
    kgEntityMergeService: { id: 'entityMergeService' },
    kgContactWorkflowService: { id: 'contactWorkflowService' },
    kgContactRelationService: { id: 'contactRelationService' },
    kgDuplicateReviewService: { id: 'duplicateReviewService' },
    contactHydrationService: { id: 'contactHydrationService' },
    deduplicationService: { id: 'deduplicationService' },
  };

  const mockCSVResult = {
    csvParserService: { id: 'csvParser' },
    columnMappingService: { id: 'columnMapping' },
    duplicateDetectionService: { id: 'duplicateDetection' },
    bulkImportService: { id: 'bulkImport' },
  };

  return {
    mockIntelligenceResult,
    mockIntegrationResult,
    mockWorkflowResult,
    mockCSVResult,
    mockInitIntelligence: vi.fn().mockResolvedValue(mockIntelligenceResult),
    mockInitIntegrations: vi.fn().mockResolvedValue(mockIntegrationResult),
    mockInitWorkflows: vi.fn().mockResolvedValue(mockWorkflowResult),
    mockInitCSV: vi.fn().mockResolvedValue(mockCSVResult),
    // Every construction is recorded so a second `new ConsentService(...)`
    // anywhere in bootstrap() is observable, not just silently duplicated.
    constructedConsentServices: [] as unknown[],
    constructedAuditLogServices: [] as unknown[],
  };
});

// ---------------------------------------------------------------------------
// Mocks for the 4 external init modules
// ---------------------------------------------------------------------------
vi.mock(
  '../../../../../src/electron/initialization/intelligence-services',
  () => ({
    initializeIntelligenceServices: mockInitIntelligence,
  })
);

vi.mock(
  '../../../../../src/electron/initialization/integration-services',
  () => ({
    initializeIntegrationServices: mockInitIntegrations,
    setContactWorkflowService: vi.fn(),
  })
);

vi.mock('../../../../../src/electron/initialization/workflow-services', () => ({
  initializeWorkflowServices: mockInitWorkflows,
}));

vi.mock('../../../../../src/electron/serviceInitialization', () => ({
  initializeCSVImportServices: mockInitCSV,
}));

// Mock SecureConfigService and ConsentService (used by ElectronAdapter for LLM registry DI)
vi.mock('../../../../../src/services/kg/SecureConfigService', () => ({
  SecureConfigService: class MockSecureConfigService {
    initialize = vi.fn().mockResolvedValue(undefined);
    isEncryptionAvailable = vi.fn().mockReturnValue(true);
    getIntegrationCredentials = vi.fn().mockResolvedValue(null);
  },
}));

vi.mock('../../../../../src/services/kg/privacy/ConsentService', () => ({
  ConsentService: class MockConsentService {
    initialize = vi.fn().mockResolvedValue(undefined);
    hasConsent = vi.fn().mockResolvedValue({ success: true, data: false });
    constructor(
      public db: unknown,
      public entityService: unknown,
      public auditLogService?: unknown
    ) {
      constructedConsentServices.push(this);
    }
  },
}));

vi.mock('../../../../../src/services/kg/privacy/AuditLogService', () => ({
  AuditLogService: class MockAuditLogService {
    initialize = vi.fn().mockResolvedValue(undefined);
    logEvent = vi.fn().mockResolvedValue({ success: true, data: {} });
    constructor(
      public db: unknown,
      public entityService: unknown
    ) {
      constructedAuditLogServices.push(this);
    }
  },
}));

// Mock NoteFileService, ActivityRegistryService, AISuggestionRepository, logger
vi.mock('../../../../../src/services/kg/NoteFileService', () => ({
  NoteFileService: class MockNoteFileService {
    constructor(public notesDir: string) {}
  },
}));

vi.mock(
  '../../../../../src/services/kg/orchestration/ActivityRegistryService',
  () => ({
    ActivityRegistryService: class MockActivityRegistryService {
      constructor(public dbService: unknown) {}
    },
  })
);

vi.mock('../../../../../src/repositories/AISuggestionRepository', () => ({
  AISuggestionRepository: class MockAISuggestionRepository {
    constructor(public db: unknown) {}
  },
}));

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------
import { ElectronAdapter } from '../../../../../src/core/composition/adapters/ElectronAdapter';
import { ConsentService } from '../../../../../src/services/kg/privacy/ConsentService';
import { AuditLogService } from '../../../../../src/services/kg/privacy/AuditLogService';
import { SecureConfigService } from '../../../../../src/services/kg/SecureConfigService';
import type { SharedServices } from '../../../../../src/core/composition/types';

/**
 * Constructor args the mocked privacy services retain, so identity — not mere
 * presence — can be asserted. `initialize` is an instance field, so each
 * construction gets its own spy.
 */
interface CapturedConsentService {
  db: unknown;
  entityService: unknown;
  auditLogService: unknown;
  initialize: ReturnType<typeof vi.fn>;
}
interface CapturedAuditLogService {
  db: unknown;
  entityService: unknown;
  initialize: ReturnType<typeof vi.fn>;
}
/** The `dependencies` object each phase-init module was called with. */
interface CapturedPhaseDeps {
  consentService: unknown;
  auditLogService?: unknown;
  secureConfigService?: unknown;
}

function lastDepsOf(fn: typeof mockInitIntelligence): CapturedPhaseDeps {
  const call = fn.mock.calls.at(-1);
  if (!call) throw new Error('phase init was never called');
  return call[1] as CapturedPhaseDeps;
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
const fakeShared: SharedServices = {
  infrastructure: {
    db: { db: { prepare: vi.fn() } } as any,
    transactionManager: {} as any,
    validationService: {} as any,
    repositoryManager: {} as any,
    htmlParserService: {} as any,
    structuredOutputValidator: {} as any,
  },
  kgCore: {
    entityService: {} as any,
    relationshipService: {} as any,
    searchService: {} as any,
  },
  workflows: {
    entityMergeService: {} as any,
    contactWorkflowService: {} as any,
    contactRelationService: {} as any,
    duplicateReviewService: {} as any,
    contactHydrationService: {} as any,
    deduplicationService: {} as any,
  },
  userSettings: {
    settingsService: {} as any,
    userService: {} as any,
  },
};

describe('ElectronAdapter', () => {
  beforeEach(() => {
    // Construction ledgers are module-scoped; clear them so each test measures
    // only its own bootstrap() call.
    constructedConsentServices.length = 0;
    constructedAuditLogServices.length = 0;
  });

  it('returns ElectronServices with all domains populated', async () => {
    const adapter = new ElectronAdapter();
    const result = await adapter.bootstrap(fakeShared, {
      notesPath: '/mock/test-notes',
    });

    expect(result.infrastructure).toBe(fakeShared.infrastructure);
    expect(result.kgCore).toBe(fakeShared.kgCore);
    expect(result.userSettings).toBe(fakeShared.userSettings);

    // Intelligence
    expect(result.intelligence.intelligenceService).toBe(
      mockIntelligenceResult.kgIntelligenceService
    );
    expect(result.intelligence.transformersService).toBe(
      mockIntelligenceResult.transformersService
    );
    expect(result.intelligence.aiProviderManager).toBe(
      mockIntelligenceResult.aiProviderManager
    );
    expect(result.intelligence.entityEmbeddingService).toBe(
      mockIntelligenceResult.entityEmbeddingService
    );

    // Integrations
    expect(result.integrations).toBe(mockIntegrationResult);

    // CSV Import
    expect(result.csvImport).toBe(mockCSVResult);

    // Workflows — overrides shared with electron-specific
    expect(result.workflows.workflowService).toBe(
      mockWorkflowResult.kgWorkflowService
    );
    expect(result.workflows.entityMergeService).toBe(
      mockWorkflowResult.kgEntityMergeService
    );
    expect(result.workflows.contactWorkflowService).toBe(
      mockWorkflowResult.kgContactWorkflowService
    );
    expect(result.workflows.contactRelationService).toBe(
      mockWorkflowResult.kgContactRelationService
    );
    expect(result.workflows.duplicateReviewService).toBe(
      mockWorkflowResult.kgDuplicateReviewService
    );
    expect(result.workflows.contactHydrationService).toBe(
      mockWorkflowResult.contactHydrationService
    );
    expect(result.workflows.deduplicationService).toBe(
      mockWorkflowResult.deduplicationService
    );

    // Standalone services
    expect(result.noteFileService).toBeDefined();
    expect(result.activityRegistryService).toBeDefined();
    expect(result.suggestionRepository).toBeDefined();
    expect(result.connectorAnalytics).toBeNull();

    // Host privacy services — real instances, not just non-undefined slots
    expect(result.privacy.consentService).toBeInstanceOf(ConsentService);
    expect(result.privacy.auditLogService).toBeInstanceOf(AuditLogService);
    expect(result.privacy.secureConfigService).toBeInstanceOf(
      SecureConfigService
    );
  });

  it('constructs exactly one ConsentService/AuditLogService and threads those same instances everywhere', async () => {
    const adapter = new ElectronAdapter();
    const result = await adapter.bootstrap(fakeShared, {
      notesPath: '/mock/test-notes',
    });

    // Exactly one of each is constructed for the whole bootstrap.
    expect(constructedConsentServices).toHaveLength(1);
    expect(constructedAuditLogServices).toHaveLength(1);
    expect(constructedConsentServices[0]).toBe(result.privacy.consentService);
    expect(constructedAuditLogServices[0]).toBe(result.privacy.auditLogService);

    // The exposed ConsentService was built on the exposed AuditLogService.
    const consent = result.privacy
      .consentService as unknown as CapturedConsentService;
    const audit = result.privacy
      .auditLogService as unknown as CapturedAuditLogService;
    expect(consent.db).toBe(fakeShared.infrastructure.db);
    expect(consent.entityService).toBe(fakeShared.kgCore.entityService);
    expect(consent.auditLogService).toBe(result.privacy.auditLogService);
    expect(audit.db).toBe(fakeShared.infrastructure.db);
    expect(audit.entityService).toBe(fakeShared.kgCore.entityService);

    // Each is initialized exactly once — no second construct-and-initialize.
    expect(consent.initialize).toHaveBeenCalledTimes(1);
    expect(audit.initialize).toHaveBeenCalledTimes(1);

    // Both downstream phases receive that very instance, not a fresh one.
    expect(lastDepsOf(mockInitIntelligence).consentService).toBe(
      result.privacy.consentService
    );
    expect(lastDepsOf(mockInitIntegrations).consentService).toBe(
      result.privacy.consentService
    );

    // Story: the host AuditLogService reaches plugins through the integrations
    // phase — it used to be resolved (and always fail) via privacy handlers.
    expect(lastDepsOf(mockInitIntegrations).auditLogService).toBe(
      result.privacy.auditLogService
    );
  });

  it('creates extended workflows with WorkflowService', async () => {
    const adapter = new ElectronAdapter();
    const result = await adapter.bootstrap(fakeShared, {
      notesPath: '/mock/test-notes',
    });

    expect(result.workflows.workflowService).toBeDefined();
    expect(result.workflows.workflowService).toBe(
      mockWorkflowResult.kgWorkflowService
    );
  });

  it('delegates to existing init modules', async () => {
    const adapter = new ElectronAdapter();
    await adapter.bootstrap(fakeShared, { notesPath: '/mock/test-notes' });

    expect(mockInitIntelligence).toHaveBeenCalledOnce();
    expect(mockInitIntegrations).toHaveBeenCalledOnce();
    expect(mockInitWorkflows).toHaveBeenCalledOnce();
    expect(mockInitCSV).toHaveBeenCalledOnce();
  });
});
