import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('electron', () => ({
  BrowserWindow: vi.fn(),
  ipcMain: {
    handle: vi.fn(),
    removeHandler: vi.fn(),
    removeAllListeners: vi.fn(),
    on: vi.fn(),
  },
  app: {
    isPackaged: false,
    getVersion: vi.fn(() => '1.0.0'),
    getPath: vi.fn(() => '/tmp'),
    getAppPath: vi.fn(() => '/tmp'),
    getName: vi.fn(() => 'PersonalFlow'),
    isReady: vi.fn(() => false),
    whenReady: vi.fn().mockResolvedValue(undefined),
    quit: vi.fn(),
    on: vi.fn(),
    once: vi.fn(),
  },
  safeStorage: {
    isEncryptionAvailable: vi.fn().mockReturnValue(true),
    encryptString: vi
      .fn()
      .mockImplementation((t: string) => Buffer.from(`enc:${t}`)),
    decryptString: vi
      .fn()
      .mockImplementation((b: Buffer) => b.toString().replace('enc:', '')),
    getSelectedStorageBackend: vi.fn().mockReturnValue('unknown'),
  },
  shell: { openExternal: vi.fn() },
  dialog: {
    showOpenDialog: vi.fn().mockResolvedValue({ filePaths: [] }),
    showSaveDialog: vi.fn().mockResolvedValue({ filePath: '' }),
    showMessageBox: vi.fn().mockResolvedValue({ response: 0 }),
    showErrorBox: vi.fn(),
  },
}));

vi.mock('../../../src/utils/userSessionManager', () => ({
  userSessionManager: {
    getCurrentUserId: vi.fn(() => 'user-1'),
    initializeCurrentUser: vi.fn(),
  },
}));

// ---------------------------------------------------------------------------
// Mock IPCHandlerFactory so we can spy on unregisterAll without running the
// full handler registration stack.  The mock metrics stub satisfies every
// getMetrics() call inside registerAndLog().
// ---------------------------------------------------------------------------
const mockUnregisterAll = vi.fn();
const mockGetMetrics = vi.fn().mockReturnValue({
  totalHandlers: 0,
  registeredChannels: [],
  rateLimitedChannels: [],
});

vi.mock('../../../src/electron/handlers/ipcHandlerFactory', () => ({
  IPCHandlerFactory: class MockIPCHandlerFactory {
    unregisterAll = mockUnregisterAll;
    getMetrics = mockGetMetrics;
    register = vi.fn();
    handle = vi.fn();
    unregister = vi.fn();
  },
}));

// ---------------------------------------------------------------------------
// Auto-mock every migrated handler module so their registerXxx functions are
// no-ops.  This lets registerHandlersWithFactory() complete without needing
// real services, while keeping the factory wiring logic under test.
// ---------------------------------------------------------------------------
vi.mock('../../../src/electron/handlers/migrated/entityHandlers', () => ({
  registerEntityHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/relationHandlers', () => ({
  registerRelationHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/searchHandlers', () => ({
  registerSearchHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/settingsHandlers', () => ({
  registerSettingsHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/agentSkillHandlers', () => ({
  registerAgentSkillHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/openAtLoginHandlers', () => ({
  registerOpenAtLoginHandlers: vi.fn(),
}));
vi.mock(
  '../../../src/electron/handlers/migrated/assistantRegistrationHandlers',
  () => ({ registerAssistantRegistrationHandlers: vi.fn() })
);
vi.mock(
  '../../../src/electron/handlers/migrated/assistantConnectHandlers',
  () => ({ registerAssistantConnectHandlers: vi.fn() })
);
vi.mock(
  '../../../src/electron/handlers/migrated/contactWorkflowHandlers',
  () => ({ registerContactWorkflowHandlers: vi.fn() })
);
vi.mock(
  '../../../src/electron/handlers/migrated/mergeWorkflowHandlers',
  () => ({ registerMergeWorkflowHandlers: vi.fn() })
);
vi.mock('../../../src/electron/handlers/migrated/intelligenceHandlers', () => ({
  registerIntelligenceHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/userHandlers', () => ({
  registerUserHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/analyticsHandlers', () => ({
  registerAnalyticsHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/linkedinHandlers', () => ({
  registerLinkedInHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/macContactHandlers', () => ({
  registerMacContactHandlers: vi.fn(),
}));
vi.mock(
  '../../../src/electron/handlers/migrated/localAIStatusHandlers',
  () => ({
    registerLocalAIStatusHandlers: vi.fn(),
  })
);
vi.mock('../../../src/electron/handlers/migrated/systemHandlers', () => ({
  registerSystemHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/updateHandlers', () => ({
  registerUpdateHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/networkHandlers', () => ({
  registerNetworkHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/companyHandlers', () => ({
  registerCompanyHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/connectorHandlers', () => ({
  registerConnectorHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/duplicateHandlers', () => ({
  registerDuplicateHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/mergeHandlers', () => ({
  registerMergeHandlers: vi.fn(),
}));
vi.mock(
  '../../../src/electron/handlers/migrated/contact/contactDetailHandlers',
  () => ({ registerContactDetailHandlers: vi.fn() })
);
vi.mock(
  '../../../src/electron/handlers/migrated/contact/contactCompanyHandlers',
  () => ({ registerContactCompanyHandlers: vi.fn() })
);
vi.mock(
  '../../../src/electron/handlers/migrated/contact/contactTagHandlers',
  () => ({ registerContactTagHandlers: vi.fn() })
);
vi.mock(
  '../../../src/electron/handlers/migrated/contact/contactBulkOperationsHandlers',
  () => ({ registerContactBulkOperationsHandlers: vi.fn() })
);
vi.mock(
  '../../../src/electron/handlers/migrated/mergeFieldSelectionHandlers',
  () => ({ registerMergeFieldSelectionHandlers: vi.fn() })
);
vi.mock('../../../src/electron/handlers/migrated/suggestionHandlers', () => ({
  registerSuggestionHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/bookmarkHandlers', () => ({
  registerBookmarkHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/navigationHandlers', () => ({
  registerNavigationHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/privacyHandlers', () => ({
  registerPrivacyHandlers: vi.fn(),
  getSharedAuditLogService: vi.fn().mockReturnValue({}),
}));
vi.mock('../../../src/electron/handlers/migrated/exportHandlers', () => ({
  registerExportHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/activityHandlers', () => ({
  registerActivityHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/tagHandlers', () => ({
  registerTagHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/taskHandlers', () => ({
  registerTaskHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/bulkImportHandlers', () => ({
  registerBulkImportHandlers: vi.fn(),
}));
// Mocked so the Story 55.4/55.6 wiring test below can inspect the EXACT deps
// registerHandlersWithFactory constructs for the email-tag workflow.
vi.mock(
  '../../../src/electron/handlers/migrated/emailTagWorkflowHandlers',
  () => ({ registerEmailTagWorkflowHandlers: vi.fn() })
);

// Story 89.1: mocked so the AD-31 gate tests below can see which hidden-source
// groups register; strength must survive the email-tag gate.
vi.mock('../../../src/electron/handlers/migrated/linkedinTabHandlers', () => ({
  registerLinkedInTabHandlers: vi.fn(),
}));
vi.mock('../../../src/electron/handlers/migrated/strengthHandlers', () => ({
  registerStrengthHandlers: vi.fn(),
}));

// Story 89.1: every suite here pins today's wiring with the AD-31 list
// inactive; the 'hidden sources' suite switches it on.
vi.mock('../../../src/shared/hiddenSources', async (importOriginal) =>
  (await import('../../helpers/hiddenSourcesMock')).mockHiddenSources(
    importOriginal
  )
);

// Mocked so the typed-records wiring test below can inspect its services.
vi.mock('../../../src/electron/handlers/migrated/recordsHandlers', () => ({
  registerRecordsHandlers: vi.fn(),
}));

// DuplicateGroupRepository and MergeFieldSelectionService are instantiated
// inside registerPrivacyAndExportHandlers when services.db is truthy.
vi.mock('../../../src/repositories/DuplicateGroupRepository', () => ({
  DuplicateGroupRepository: class MockDuplicateGroupRepository {},
}));
vi.mock(
  '../../../src/services/kg/workflows/merge/MergeFieldSelectionService',
  () => ({
    MergeFieldSelectionService: class MockMergeFieldSelectionService {},
  })
);

beforeEach(async () => {
  const { setHiddenSources } = await import('../../helpers/hiddenSourcesMock');
  setHiddenSources([]);
});

describe('hidden sources never register (Story 89.1, AD-31)', () => {
  async function boot(hidden: readonly string[]) {
    const [
      { setHiddenSources },
      { registerHandlersWithFactory, shutdownHandlers },
      { registerEmailTagWorkflowHandlers },
      { registerLinkedInTabHandlers },
      { registerStrengthHandlers },
    ] = await Promise.all([
      import('../../helpers/hiddenSourcesMock'),
      import('../../../src/electron/handlers/registerHandlers'),
      import('../../../src/electron/handlers/migrated/emailTagWorkflowHandlers'),
      import('../../../src/electron/handlers/migrated/linkedinTabHandlers'),
      import('../../../src/electron/handlers/migrated/strengthHandlers'),
    ]);
    setHiddenSources(hidden);
    vi.mocked(registerEmailTagWorkflowHandlers).mockClear();
    vi.mocked(registerLinkedInTabHandlers).mockClear();
    vi.mocked(registerStrengthHandlers).mockClear();
    await registerHandlersWithFactory(
      { db: null, suggestionRepository: null, kgUserService: null } as any,
      {} as any
    );
    await shutdownHandlers();
    return {
      emailTag: vi.mocked(registerEmailTagWorkflowHandlers),
      linkedinTab: vi.mocked(registerLinkedInTabHandlers),
      strength: vi.mocked(registerStrengthHandlers),
    };
  }

  it('skips the LinkedIn tab and email-tag groups but keeps strength when the list is active', async () => {
    const { emailTag, linkedinTab, strength } = await boot([
      'gmail',
      'linkedin',
      'calendar',
      'outlook',
    ]);
    expect(linkedinTab).not.toHaveBeenCalled();
    expect(emailTag).not.toHaveBeenCalled();
    expect(strength).toHaveBeenCalledTimes(1);
  });

  it('registers both groups when the list is inactive', async () => {
    const { emailTag, linkedinTab } = await boot([]);
    expect(linkedinTab).toHaveBeenCalledTimes(1);
    expect(emailTag).toHaveBeenCalledTimes(1);
  });

  it('keeps the email-tag group while one of its sources (calendar) is visible', async () => {
    const { emailTag, linkedinTab } = await boot(['gmail', 'linkedin']);
    expect(emailTag).toHaveBeenCalledTimes(1);
    expect(linkedinTab).not.toHaveBeenCalled();
  });
});

describe('registerSystemHandlersOnly', () => {
  // vi.resetModules() forces a fresh re-evaluation of the ENTIRE handler
  // import graph (hundreds of modules) on the dynamic import below — under
  // 4-worker CI contention that regularly exceeds the default 5s timeout
  // (recurring one-off CI failure across unrelated PRs). The generous
  // timeout reflects real import cost, not slow logic.
  it('is a no-op that does not throw', { timeout: 30000 }, async () => {
    vi.resetModules();
    const { registerSystemHandlersOnly } =
      await import('../../../src/electron/handlers/registerHandlers');
    expect(() => registerSystemHandlersOnly()).not.toThrow();
  });
});

describe('shutdownHandlers', () => {
  it('is a no-op when factory is null (calls resolves cleanly)', async () => {
    const { shutdownHandlers } =
      await import('../../../src/electron/handlers/registerHandlers');
    // shutdownHandlers when factory is null should be a no-op
    await expect(shutdownHandlers()).resolves.toBeUndefined();
  });
});

describe('agent skill handlers (Story 92.2)', () => {
  it('registers the agent skill group once, even without a database', async () => {
    const [
      { registerHandlersWithFactory, shutdownHandlers },
      { registerAgentSkillHandlers },
    ] = await Promise.all([
      import('../../../src/electron/handlers/registerHandlers'),
      import('../../../src/electron/handlers/migrated/agentSkillHandlers'),
    ]);
    vi.mocked(registerAgentSkillHandlers).mockClear();

    await registerHandlersWithFactory(
      { db: null, kgUserService: null } as any,
      {} as any
    );

    expect(registerAgentSkillHandlers).toHaveBeenCalledTimes(1);
    await shutdownHandlers();
  });
});

describe('open at login handlers', () => {
  it('registers the open-at-login group once, even without a database', async () => {
    const [
      { registerHandlersWithFactory, shutdownHandlers },
      { registerOpenAtLoginHandlers },
    ] = await Promise.all([
      import('../../../src/electron/handlers/registerHandlers'),
      import('../../../src/electron/handlers/migrated/openAtLoginHandlers'),
    ]);
    vi.mocked(registerOpenAtLoginHandlers).mockClear();

    await registerHandlersWithFactory(
      { db: null, kgUserService: null } as any,
      {} as any
    );

    expect(registerOpenAtLoginHandlers).toHaveBeenCalledTimes(1);
    await shutdownHandlers();
  });
});

describe('typed-records production wiring (slice 1a)', () => {
  it('registers the records handlers with live services when a db is ready', async () => {
    const [
      { registerHandlersWithFactory, shutdownHandlers },
      { registerRecordsHandlers },
      { AttributeValueService },
    ] = await Promise.all([
      import('../../../src/electron/handlers/registerHandlers'),
      import('../../../src/electron/handlers/migrated/recordsHandlers'),
      import('../../../src/services/kg/records/AttributeValueService'),
    ]);
    vi.mocked(registerRecordsHandlers).mockClear();
    const mockServices = {
      db: { prepare: vi.fn(), get: vi.fn(), all: vi.fn() },
      kgUserService: null,
    } as any;

    await registerHandlersWithFactory(mockServices, {} as any);

    expect(registerRecordsHandlers).toHaveBeenCalledTimes(1);
    const deps = vi.mocked(registerRecordsHandlers).mock.calls[0][1];
    expect(deps.attributeValues).toBeInstanceOf(AttributeValueService);

    await shutdownHandlers();
  });
});

describe('email-tag workflow production wiring (Stories 55.4/55.6)', () => {
  // A one-line condition regression here would silently kill interaction
  // recording + job-change hints (the workflow degrades to tag-only without
  // erroring), so the wiring is pinned: when the db + suggestion repo are
  // ready, registerHandlersWithFactory must hand the email-tag workflow REAL
  // ContactInteractionRepository / JobChangeHintService instances.
  it('constructs a real ContactInteractionRepository and JobChangeHintService when db + suggestionRepository are ready', async () => {
    const [
      { registerHandlersWithFactory, shutdownHandlers },
      { registerEmailTagWorkflowHandlers },
      { ContactInteractionRepository },
      { JobChangeHintService },
    ] = await Promise.all([
      import('../../../src/electron/handlers/registerHandlers'),
      import('../../../src/electron/handlers/migrated/emailTagWorkflowHandlers'),
      import('../../../src/repositories/ContactInteractionRepository'),
      import('../../../src/services/kg/workflows/JobChangeHintService'),
    ]);

    vi.mocked(registerEmailTagWorkflowHandlers).mockClear();
    const mockServices = {
      db: { prepare: vi.fn(), get: vi.fn(), all: vi.fn() },
      suggestionRepository: { create: vi.fn(), findWithOptions: vi.fn() },
      kgUserService: null,
    } as any;

    await registerHandlersWithFactory(mockServices, {} as any);

    expect(registerEmailTagWorkflowHandlers).toHaveBeenCalledTimes(1);
    const deps = vi.mocked(registerEmailTagWorkflowHandlers).mock
      .calls[0][1] as any;
    expect(deps.contactInteractionRepository).toBeInstanceOf(
      ContactInteractionRepository
    );
    expect(deps.jobChangeHintService).toBeInstanceOf(JobChangeHintService);
    // The workflow must see the SAME suggestion repo the rest of the app uses.
    expect(deps.suggestionRepository).toBe(mockServices.suggestionRepository);

    await shutdownHandlers();
  });

  it('passes null stores when the db is not ready (workflow degrades to tag-only, never crashes)', async () => {
    const [
      { registerHandlersWithFactory, shutdownHandlers },
      { registerEmailTagWorkflowHandlers },
    ] = await Promise.all([
      import('../../../src/electron/handlers/registerHandlers'),
      import('../../../src/electron/handlers/migrated/emailTagWorkflowHandlers'),
    ]);

    vi.mocked(registerEmailTagWorkflowHandlers).mockClear();
    const mockServices = {
      db: null,
      suggestionRepository: { create: vi.fn(), findWithOptions: vi.fn() },
      kgUserService: null,
    } as any;

    await registerHandlersWithFactory(mockServices, {} as any);

    const deps = vi.mocked(registerEmailTagWorkflowHandlers).mock
      .calls[0][1] as any;
    expect(deps.contactInteractionRepository).toBeNull();
    expect(deps.jobChangeHintService).toBeNull();

    await shutdownHandlers();
  });

  it('passes a null jobChangeHintService (but a real interaction repo) when only the suggestion repo is missing', async () => {
    const [
      { registerHandlersWithFactory, shutdownHandlers },
      { registerEmailTagWorkflowHandlers },
      { ContactInteractionRepository },
    ] = await Promise.all([
      import('../../../src/electron/handlers/registerHandlers'),
      import('../../../src/electron/handlers/migrated/emailTagWorkflowHandlers'),
      import('../../../src/repositories/ContactInteractionRepository'),
    ]);

    vi.mocked(registerEmailTagWorkflowHandlers).mockClear();
    const mockServices = {
      db: { prepare: vi.fn(), get: vi.fn(), all: vi.fn() },
      suggestionRepository: null,
      kgUserService: null,
    } as any;

    await registerHandlersWithFactory(mockServices, {} as any);

    const deps = vi.mocked(registerEmailTagWorkflowHandlers).mock
      .calls[0][1] as any;
    expect(deps.contactInteractionRepository).toBeInstanceOf(
      ContactInteractionRepository
    );
    expect(deps.jobChangeHintService).toBeNull();

    await shutdownHandlers();
  });
});

describe('manual-edit survivorship tap production wiring (PR #892)', () => {
  // Deleting the four injected repos at registerHandlers.ts leaves every unit
  // test green and diff coverage at 100% — registerAndLog *executes* the arrow
  // without anything asserting its argument — while silently reverting the
  // survivorship fix. So the wiring is pinned here.
  it('hands the contact-workflow handlers the real survivorship repositories', async () => {
    const [
      { registerHandlersWithFactory, shutdownHandlers },
      { registerContactWorkflowHandlers },
      { ContactSourceRecordRepository },
      { FieldProvenanceRepository },
      { FieldPinRepository },
    ] = await Promise.all([
      import('../../../src/electron/handlers/registerHandlers'),
      import('../../../src/electron/handlers/migrated/contactWorkflowHandlers'),
      import('../../../src/repositories/ContactSourceRecordRepository'),
      import('../../../src/repositories/FieldProvenanceRepository'),
      import('../../../src/repositories/FieldPinRepository'),
    ]);

    vi.mocked(registerContactWorkflowHandlers).mockClear();
    const mockServices = {
      db: { prepare: vi.fn(), get: vi.fn(), all: vi.fn() },
      suggestionRepository: null,
      kgUserService: null,
    } as any;

    await registerHandlersWithFactory(mockServices, {} as any);

    const deps = vi.mocked(registerContactWorkflowHandlers).mock
      .calls[0][1] as any;
    expect(deps.contactSourceRecordRepository).toBeInstanceOf(
      ContactSourceRecordRepository
    );
    expect(deps.fieldProvenanceRepository).toBeInstanceOf(
      FieldProvenanceRepository
    );
    expect(deps.fieldPinRepository).toBeInstanceOf(FieldPinRepository);
    expect(deps.survivorshipService).toBeTruthy();

    await shutdownHandlers();
  });

  // Both edit paths accumulate into the SAME (manual, entityId) row. If they
  // were handed different repository instances the shared-state promise in
  // contact-workflow-services.types.ts would be silently broken.
  it('shares one repository instance between the entity and contact-workflow taps', async () => {
    const [
      { registerHandlersWithFactory, shutdownHandlers },
      { registerContactWorkflowHandlers },
      { registerEntityHandlers },
    ] = await Promise.all([
      import('../../../src/electron/handlers/registerHandlers'),
      import('../../../src/electron/handlers/migrated/contactWorkflowHandlers'),
      import('../../../src/electron/handlers/migrated/entityHandlers'),
    ]);

    vi.mocked(registerContactWorkflowHandlers).mockClear();
    vi.mocked(registerEntityHandlers).mockClear();
    const mockServices = {
      db: { prepare: vi.fn(), get: vi.fn(), all: vi.fn() },
      suggestionRepository: null,
      kgUserService: null,
    } as any;

    await registerHandlersWithFactory(mockServices, {} as any);

    const workflowDeps = vi.mocked(registerContactWorkflowHandlers).mock
      .calls[0][1] as any;
    const entityDeps = vi.mocked(registerEntityHandlers).mock
      .calls[0][1] as any;

    expect(workflowDeps.contactSourceRecordRepository).toBe(
      entityDeps.contactSourceRecordRepository
    );
    expect(workflowDeps.fieldProvenanceRepository).toBe(
      entityDeps.fieldProvenanceRepository
    );
    expect(workflowDeps.survivorshipService).toBe(
      entityDeps.survivorshipService
    );

    await shutdownHandlers();
  });
});

describe('shutdownHandlers — with active factory', () => {
  beforeEach(() => {
    mockUnregisterAll.mockClear();
    mockGetMetrics.mockClear();
    mockGetMetrics.mockReturnValue({
      totalHandlers: 0,
      registeredChannels: [],
      rateLimitedChannels: [],
    });
  });

  it('calls unregisterAll() exactly once when factory is populated', async () => {
    const { registerHandlersWithFactory, shutdownHandlers } =
      await import('../../../src/electron/handlers/registerHandlers');

    // Minimal services object — all nulls except db (to exercise the
    // MergeFieldSelection branch) and kgUserService (to skip userSession init).
    const mockServices = {
      db: { prepare: vi.fn() },
      kgUserService: null,
    } as any;

    const mockWindow = {} as any;

    await registerHandlersWithFactory(mockServices, mockWindow);
    await shutdownHandlers();

    expect(mockUnregisterAll).toHaveBeenCalledTimes(1);
  });

  it('does not call unregisterAll() a second time after factory is cleared', async () => {
    const { registerHandlersWithFactory, shutdownHandlers } =
      await import('../../../src/electron/handlers/registerHandlers');

    const mockServices = { db: null, kgUserService: null } as any;
    const mockWindow = {} as any;

    await registerHandlersWithFactory(mockServices, mockWindow);
    await shutdownHandlers(); // first call — populates then clears factory
    await shutdownHandlers(); // second call — factory is now null, must be a no-op

    expect(mockUnregisterAll).toHaveBeenCalledTimes(1);
  });
});

describe('task handler wiring (M9)', () => {
  it('registers the local AI status handlers once (DW-823 retired the cloud-key and hardware groups)', async () => {
    const [
      { registerHandlersWithFactory, shutdownHandlers },
      { registerLocalAIStatusHandlers },
    ] = await Promise.all([
      import('../../../src/electron/handlers/registerHandlers'),
      import('../../../src/electron/handlers/migrated/localAIStatusHandlers'),
    ]);
    vi.mocked(registerLocalAIStatusHandlers).mockClear();
    await registerHandlersWithFactory(
      { db: null, kgEntityService: {}, kgRelationshipService: {} } as any,
      {} as any
    );
    expect(registerLocalAIStatusHandlers).toHaveBeenCalledTimes(1);
    await shutdownHandlers();
  });

  it('registers the task handlers with a TaskService built from the KG services', async () => {
    const [
      { registerHandlersWithFactory, shutdownHandlers },
      { registerTaskHandlers },
      { TaskService },
      { notifyTaskWrite },
    ] = await Promise.all([
      import('../../../src/electron/handlers/registerHandlers'),
      import('../../../src/electron/handlers/migrated/taskHandlers'),
      import('../../../src/services/kg/tasks/TaskService'),
      import('../../../src/electron/taskReminders'),
    ]);
    vi.mocked(registerTaskHandlers).mockClear();
    await registerHandlersWithFactory(
      { db: null, kgEntityService: {}, kgRelationshipService: {} } as any,
      {} as any
    );
    expect(registerTaskHandlers).toHaveBeenCalledTimes(1);
    const deps = vi.mocked(registerTaskHandlers).mock.calls[0][1] as any;
    expect(deps.taskService).toBeInstanceOf(TaskService);
    // Task writes re-arm the reminder scheduler.
    expect(deps.onTasksChanged).toBe(notifyTaskWrite);
    await shutdownHandlers();
  });

  it('passes no TaskService when the KG services are missing (parseDue still works)', async () => {
    const [
      { registerHandlersWithFactory, shutdownHandlers },
      { registerTaskHandlers },
    ] = await Promise.all([
      import('../../../src/electron/handlers/registerHandlers'),
      import('../../../src/electron/handlers/migrated/taskHandlers'),
    ]);
    vi.mocked(registerTaskHandlers).mockClear();
    await registerHandlersWithFactory({ db: null } as any, {} as any);
    const deps = vi.mocked(registerTaskHandlers).mock.calls[0][1] as any;
    expect(deps.taskService).toBeNull();
    await shutdownHandlers();
  });
});

describe('assistant registration wiring (Story 92.3)', () => {
  it('registers the kg:settings:registerAssistant group once', async () => {
    const [
      { registerHandlersWithFactory, shutdownHandlers },
      { registerAssistantRegistrationHandlers },
    ] = await Promise.all([
      import('../../../src/electron/handlers/registerHandlers'),
      import('../../../src/electron/handlers/migrated/assistantRegistrationHandlers'),
    ]);
    vi.mocked(registerAssistantRegistrationHandlers).mockClear();
    await registerHandlersWithFactory({ db: null } as any, {} as any);
    expect(registerAssistantRegistrationHandlers).toHaveBeenCalledTimes(1);
    await shutdownHandlers();
  });
});

describe('assistant connect wiring (Story 92.5)', () => {
  it('registers the kg:settings:connectAssistant group once', async () => {
    const [
      { registerHandlersWithFactory, shutdownHandlers },
      { registerAssistantConnectHandlers },
    ] = await Promise.all([
      import('../../../src/electron/handlers/registerHandlers'),
      import('../../../src/electron/handlers/migrated/assistantConnectHandlers'),
    ]);
    vi.mocked(registerAssistantConnectHandlers).mockClear();
    await registerHandlersWithFactory({ db: null } as any, {} as any);
    expect(registerAssistantConnectHandlers).toHaveBeenCalledTimes(1);
    await shutdownHandlers();
  });
});
