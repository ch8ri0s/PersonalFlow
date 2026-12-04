import { describe, it, expect, vi } from 'vitest';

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
  mockSetContactSyncSweepRunner,
  mockSetContactWorkflowService,
  mockSetContactDedupChecker,
  auditLogConstructorArgs,
  agentActivityRepositorySentinel,
} = vi.hoisted(() => {
  const auditLogConstructorArgs: unknown[][] = [];
  const agentActivityRepositorySentinel = { id: 'agentActivityRepository' };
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
    navigationTrackingService: { id: 'navTracking' },
    networkStatusService: { id: 'networkStatus' },
    offlineQueueService: { id: 'offlineQueue' },
    autoSyncScheduler: { id: 'autoSync' },
  };

  const mockWorkflowResult = {
    kgWorkflowService: { id: 'workflowService' },
    kgEntityMergeService: { id: 'entityMergeService' },
    kgContactWorkflowService: {
      id: 'contactWorkflowService',
      setDuplicateDetectionService: vi.fn(),
    },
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
    auditLogConstructorArgs,
    agentActivityRepositorySentinel,
    mockIntelligenceResult,
    mockIntegrationResult,
    mockWorkflowResult,
    mockCSVResult,
    mockInitIntelligence: vi.fn().mockResolvedValue(mockIntelligenceResult),
    mockInitIntegrations: vi.fn().mockResolvedValue(mockIntegrationResult),
    mockInitWorkflows: vi.fn().mockResolvedValue(mockWorkflowResult),
    mockInitCSV: vi.fn().mockResolvedValue(mockCSVResult),
    mockSetContactSyncSweepRunner: vi.fn(),
    mockSetContactWorkflowService: vi.fn(),
    mockSetContactDedupChecker: vi.fn(),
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
    setContactWorkflowService: mockSetContactWorkflowService,
  })
);

vi.mock('../../../../../src/electron/initialization/workflow-services', () => ({
  initializeWorkflowServices: mockInitWorkflows,
}));

vi.mock('../../../../../src/electron/serviceInitialization', () => ({
  initializeCSVImportServices: mockInitCSV,
}));

vi.mock('../../../../../src/electron/initialization/contactSyncWiring', () => ({
  setContactSyncSweepRunner: mockSetContactSyncSweepRunner,
}));

vi.mock(
  '../../../../../src/electron/initialization/contactDedupWiring',
  () => ({
    setContactDedupChecker: mockSetContactDedupChecker,
  })
);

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
  },
}));

vi.mock('../../../../../src/services/kg/privacy/AuditLogService', () => ({
  AuditLogService: class MockAuditLogService {
    constructor(...args: unknown[]) {
      auditLogConstructorArgs.push(args);
    }
    initialize = vi.fn().mockResolvedValue(undefined);
    logEvent = vi.fn().mockResolvedValue({ success: true, data: {} });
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
import type { SharedServices } from '../../../../../src/core/composition/types';
import { AGENT_CATALOG } from '../../../../../src/mcp/catalog';

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------
const fakeShared: SharedServices = {
  infrastructure: {
    db: { db: { prepare: vi.fn() } } as any,
    transactionManager: {} as any,
    validationService: {} as any,
    repositoryManager: {
      // An unknown host: `getGrant` resolves every tool at its default.
      getAgentHostGrantRepository: vi.fn(() => ({ get: vi.fn(() => null) })),
      getAgentActivityRepository: vi.fn(() => agentActivityRepositorySentinel),
    } as any,
    htmlParserService: {} as any,
    structuredOutputValidator: {} as any,
  },
  kgCore: {
    entityService: { onEntityEvent: vi.fn() } as any,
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
  it('passes the agent activity reader to AuditLogService (Story 71.6)', async () => {
    auditLogConstructorArgs.length = 0;
    await new ElectronAdapter().bootstrap(fakeShared, {
      notesPath: '/mock/test-notes',
    });
    expect(auditLogConstructorArgs).toHaveLength(1);
    expect(auditLogConstructorArgs[0][2]).toBe(agentActivityRepositorySentinel);
  });

  it('builds one AgentHostGrantService over the whole agent catalog (Story 71.3)', async () => {
    const result = await new ElectronAdapter().bootstrap(fakeShared, {
      notesPath: '/mock/test-notes',
    });
    const grant =
      await result.privacy.agentHostGrantService.getGrant('claude-code');
    expect(grant.success).toBe(true);
    expect(grant.data?.tool_modes.map((t) => [t.tool, t.tool_class])).toEqual(
      AGENT_CATALOG.map((entry) => [entry.name, entry.class])
    );
    // An empty tool list would hide IG1: remove-relation must resolve off.
    expect(
      grant.data?.tool_modes.find((t) => t.tool === 'remove-relation')?.mode
    ).toBe('off');
  });

  it('subscribes the Contact-delete audit redaction on the entity facade (DW-335)', async () => {
    const { onEntityEvent } = fakeShared.kgCore.entityService as unknown as {
      onEntityEvent: ReturnType<typeof vi.fn>;
    };
    onEntityEvent.mockClear();

    await new ElectronAdapter().bootstrap(fakeShared, {
      notesPath: '/mock/test-notes',
    });

    expect(onEntityEvent).toHaveBeenCalledWith('deleted', expect.any(Function));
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

    // Host privacy services — single ConsentService authority
    expect(result.privacy.consentService).toBeDefined();
    expect(result.privacy.auditLogService).toBeDefined();
    expect(result.privacy.secureConfigService).toBeDefined();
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

  it('hands the first-sync dedup sweep the real duplicate-detection service (Story 54.2)', async () => {
    const adapter = new ElectronAdapter();
    await adapter.bootstrap(fakeShared, { notesPath: '/mock/test-notes' });

    expect(mockSetContactSyncSweepRunner).toHaveBeenCalledOnce();
    expect(mockSetContactSyncSweepRunner.mock.calls[0][0]).toBe(
      mockCSVResult.duplicateDetectionService
    );
  });

  it('wires the targeted duplicate check into the contact workflow and the plugin contactDedup port (DW-282)', async () => {
    const adapter = new ElectronAdapter();
    await adapter.bootstrap(fakeShared, { notesPath: '/mock/test-notes' });

    expect(
      mockWorkflowResult.kgContactWorkflowService.setDuplicateDetectionService
    ).toHaveBeenCalledWith(mockCSVResult.duplicateDetectionService);
    expect(mockSetContactDedupChecker).toHaveBeenCalledWith(
      mockCSVResult.duplicateDetectionService
    );
  });

  it('hands plugin contexts the real contact workflow once it exists (Story 54.2 contact sync creates through it)', async () => {
    const adapter = new ElectronAdapter();
    await adapter.bootstrap(fakeShared, { notesPath: '/mock/test-notes' });

    expect(mockSetContactWorkflowService).toHaveBeenCalledOnce();
    expect(mockSetContactWorkflowService.mock.calls[0][0]).toBe(
      mockWorkflowResult.kgContactWorkflowService
    );
  });
});
