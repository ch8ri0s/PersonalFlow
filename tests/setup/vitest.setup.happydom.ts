import { vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import './vitest.setup.base';

// ── Phase 1.5: real fs for renderer tests ────────────────────────────────────
// vitest.setup.base mocks 'fs' for the node projects. Renderer code never
// imports fs; the only happy-dom users are tests that read real files
// (locale JSON, CSS). Under vitest 4 they got the real module because 'fs'
// and 'node:fs' resolved separately in this project; vitest 5 resolves both
// to one module, so the base mock would hand them 'mock-file-content'.
// doUnmock (not hoisted) runs after the base mock is registered.
vi.doUnmock('fs');
vi.doUnmock('node:fs');

// ── Phase 2: i18n (529 lines — skipped by node project) ──────────────────────
import './i18n-setup';

// ── Phase 3: DOM Mocks (122 lines — skipped by node project) ─────────────────
import './dom-mocks';

// ── Phase 3.5: react-hot-toast Global Mock ───────────────────────────────────
// useToast hook imports `toast` (default export) from react-hot-toast.
// This global mock ensures all frontend tests have a working default export.
// Individual test files can override with their own vi.mock() if needed.
vi.mock('react-hot-toast', () => {
  const mockToast = Object.assign(vi.fn(), {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    warning: vi.fn(),
    custom: vi.fn(),
    dismiss: vi.fn(),
  });
  return { default: mockToast, toast: mockToast, Toaster: () => null };
});

// ── Phase 3.6: useToast Global Mock ─────────────────────────────────────────
// useToast wraps react-hot-toast via showProgressToast → toast.custom().
// Tests that assert on toast.success/error need a direct mock of useToast
// so calls go straight to vi.fn() instead of through showProgressToast.
// The mock API is exposed on window.__mockToastApi for test assertions.
vi.mock('../../src/renderer/src/hooks/app/useToast', () => {
  const mockToastApi = {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    loading: vi.fn(),
    dismiss: vi.fn(),
    promise: vi.fn(),
    custom: vi.fn(),
    successWithUndo: vi.fn(),
  };
  // Expose globally so tests can access the mock for assertions
  if (typeof globalThis !== 'undefined') {
    (globalThis as any).__mockToastApi = mockToastApi;
  }
  return {
    useToast: () => mockToastApi,
    showProgressToast: vi.fn(),
    sanitizeContent: (s: string) => s,
    getSafeErrorMessage: () => 'An unexpected error occurred',
    truncate: (s: string) => s,
    rawToast: Object.assign(vi.fn(), {
      success: vi.fn(),
      error: vi.fn(),
      custom: vi.fn(),
      dismiss: vi.fn(),
    }),
  };
});

// ── Phase 4: Frontend Logger Mock ─────────────────────────────────────────────
const createLoggerMock = () => ({
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  setOptions: vi.fn(),
  getOptions: vi.fn().mockReturnValue({
    level: 'debug',
    timestamp: true,
    console: true,
    sendToMain: false,
  }),
  formatLogMessage: vi.fn((level: string, message: string, data = {}) => {
    const timestamp = `[${new Date().toISOString()}]`;
    const dataStr =
      data && Object.keys(data).length > 0 ? JSON.stringify(data) : '';
    return `${timestamp} ${level.toUpperCase()}: ${message}${dataStr ? ' ' + dataStr : ''}`;
  }),
});

vi.mock('../../src/renderer/src/utils/logger', () => {
  const mockLogger = createLoggerMock();
  return {
    logger: mockLogger,
    default: mockLogger,
  };
});

// ── Phase 5: KG Mocks (window.kg — skipped by node project) ──────────────────
if (typeof window !== 'undefined') {
  Object.defineProperty(window, 'kg', {
    value: {
      // System operations
      isServicesReady: vi.fn().mockResolvedValue(true),
      system: vi.fn().mockResolvedValue({ success: true, data: null }),

      // Generic invoke method for all KG operations
      invoke: vi.fn().mockResolvedValue({ success: true, data: null }),

      // Legacy query method for backward compatibility
      query: vi.fn().mockResolvedValue({ success: true, data: null }),

      // Direct createContact method
      createContact: vi.fn().mockResolvedValue({
        success: true,
        data: { id: 'mock-contact-id', type: 'Contact' },
      }),

      // Core entity operations
      entity: {
        create: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'mock-entity-id', type: 'Contact' },
        }),
        get: vi.fn().mockResolvedValue({ success: true, data: null }),
        getBatch: vi.fn().mockResolvedValue({ success: true, data: [] }),
        query: vi.fn().mockResolvedValue({ success: true, data: [] }),
        update: vi
          .fn()
          .mockResolvedValue({ success: true, data: { id: 'mock-entity-id' } }),
        delete: vi.fn().mockResolvedValue({ success: true, data: true }),
        search: vi.fn().mockResolvedValue({ success: true, data: [] }),
        getByType: vi.fn().mockResolvedValue({ success: true, data: [] }),
      },

      // Relationship operations
      relation: {
        create: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'mock-relation-id' },
        }),
        get: vi.fn().mockResolvedValue({ success: true, data: null }),
        delete: vi.fn().mockResolvedValue({ success: true, data: true }),
        traverse: vi.fn().mockResolvedValue({ success: true, data: [] }),
        network: vi.fn().mockResolvedValue({ success: true, data: [] }),
        findRelations: vi.fn().mockResolvedValue({ success: true, data: [] }),
        getBatch: vi.fn().mockResolvedValue({ success: true, data: {} }),
        // Story 93.2: the onboarding graph pane's read — an empty graph
        getOnboardingGraph: vi.fn().mockResolvedValue({
          success: true,
          data: {
            contact_total: 0,
            organisation_total: 0,
            contacts: [],
            organisations: [],
            links: [],
          },
        }),
      },

      // Unified search across all entities
      search: {
        semantic: vi.fn().mockResolvedValue({ success: true, data: [] }),
        byEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
        byPhone: vi.fn().mockResolvedValue({ success: true, data: [] }),
        duplicates: vi.fn().mockResolvedValue({ success: true, data: [] }),
        fullText: vi.fn().mockResolvedValue({ success: true, data: [] }),
        findPath: vi.fn().mockResolvedValue({
          success: true,
          data: { found: false, path: [], relations: [] },
        }),
        findAllPaths: vi.fn().mockResolvedValue({
          success: true,
          data: { found: false, paths: [], totalPathsFound: 0 },
        }),
      },

      // Workflow operations
      workflow: {
        createContact: vi.fn().mockResolvedValue({
          success: true,
          data: { id: 'mock-contact-id' },
        }),
        mergeEntities: vi.fn().mockResolvedValue({
          success: true,
          data: { mergedId: 'mock-merged-id' },
        }),
        importData: vi
          .fn()
          .mockResolvedValue({ success: true, data: { imported: 0 } }),
        deduplicateAll: vi
          .fn()
          .mockResolvedValue({ success: true, data: { duplicatesFound: 0 } }),
      },

      // Intelligence/AI operations
      intelligence: {
        generateText: vi
          .fn()
          .mockResolvedValue({ success: true, data: 'Mock AI response' }),
        enrichEntity: vi.fn().mockResolvedValue({ success: true, data: {} }),
        extractEntities: vi.fn().mockResolvedValue({ success: true, data: [] }),
        generateEmbedding: vi.fn().mockResolvedValue({
          success: true,
          data: new Float32Array([0.1, 0.2, 0.3]),
        }),
      },

      // Settings as entities in KG
      settings: {
        get: vi.fn().mockResolvedValue({
          success: true,
          data: {
            analyticsSettings: {
              enabled: false,
              shareErrorData: false,
              shareUsageData: false,
              consentDate: null,
            },
            debugTraces: false,
          },
        }),
        set: vi.fn().mockResolvedValue({ success: true, data: undefined }),
        getAll: vi.fn().mockResolvedValue({ success: true, data: {} }),
        update: vi.fn().mockResolvedValue({ success: true, data: undefined }),
      },

      // Version/update management
      version: {
        getInfo: vi.fn().mockResolvedValue({
          success: true,
          data: {
            version: '1.0.0',
            current: '1.0.0',
            isDev: true,
            platform: 'darwin',
          },
        }),
        check: vi.fn().mockResolvedValue({
          success: true,
          data: { updateAvailable: false },
        }),
        download: vi.fn().mockResolvedValue({ success: true }),
        install: vi.fn().mockResolvedValue({ success: true }),
      },

      // User management through KG
      user: {
        getCurrent: vi
          .fn()
          .mockResolvedValue({ success: true, data: { id: 'mock-user-id' } }),
        update: vi.fn().mockResolvedValue({ success: true, data: undefined }),
        getPreferences: vi.fn().mockResolvedValue({ success: true, data: {} }),
        setPreference: vi
          .fn()
          .mockResolvedValue({ success: true, data: undefined }),
        getOnboarding: vi.fn().mockResolvedValue({
          success: true,
          data: { completed: true, step: 0 },
        }),
        updateOnboarding: vi.fn().mockResolvedValue({
          success: true,
          data: { completed: true, step: 0 },
        }),
        getEmails: vi.fn().mockResolvedValue({ success: true, data: [] }),
        addEmail: vi
          .fn()
          .mockResolvedValue({ success: true, data: { id: 'mock-email-id' } }),
        updateEmail: vi
          .fn()
          .mockResolvedValue({ success: true, data: undefined }),
        removeEmail: vi
          .fn()
          .mockResolvedValue({ success: true, data: undefined }),
      },

      // Gmail scan operations (Story 5.2, used by Gmail onboarding Story 8-2)
      gmailScan: {
        start: vi.fn().mockResolvedValue({ success: true }),
        getProgress: vi.fn().mockResolvedValue({
          success: true,
          data: { status: 'idle', discoveredContacts: 0, scannedEmails: 0 },
        }),
        cancel: vi.fn().mockResolvedValue({ success: true }),
        getStatus: vi.fn().mockResolvedValue({
          success: true,
          data: { status: 'idle' },
        }),
        createSuggestions: vi.fn().mockResolvedValue({
          success: true,
          data: { total_discovered: 0, suggestions_created: 0 },
        }),
        getContactSuggestions: vi
          .fn()
          .mockResolvedValue({ success: true, data: [] }),
        rejectSuggestion: vi
          .fn()
          .mockResolvedValue({ success: true, data: { rejected: true } }),
        onProgress: vi.fn().mockReturnValue(() => {}),
      },

      // Activity operations (Story 15.1, 15.3)
      activity: {
        getActive: vi.fn().mockResolvedValue({ success: true, data: [] }),
        getRecent: vi.fn().mockResolvedValue({ success: true, data: [] }),
        cancel: vi
          .fn()
          .mockResolvedValue({ success: true, data: { cancelled: true } }),
        retry: vi.fn().mockResolvedValue({ success: true, data: null }),
        onProgress: vi.fn().mockReturnValue(() => {}),
      },

      // Duplicate detection operations (Story 16.1)
      duplicate: {
        findAll: vi
          .fn()
          .mockResolvedValue({ success: true, data: { duplicate_groups: [] } }),
        findForEntity: vi
          .fn()
          .mockResolvedValue({ success: true, data: { duplicate_groups: [] } }),
        getGroups: vi.fn().mockResolvedValue({
          success: true,
          data: { groups: [], total_count: 0, has_more: false },
        }),
        markReviewed: vi
          .fn()
          .mockResolvedValue({ success: true, data: { updated: true } }),
        dismiss: vi
          .fn()
          .mockResolvedValue({ success: true, data: { dismissed: true } }),
      },

      // Chat operations (Story 38-1, 38-2, 38-3)
      chat: {
        extract: vi
          .fn()
          .mockResolvedValue({ success: true, data: { action: 'clarify' } }),
        confirmSuggestion: vi
          .fn()
          .mockResolvedValue({ success: true, data: {} }),
        confirmBatch: vi
          .fn()
          .mockResolvedValue({ success: true, data: { items: [] } }),
        enrich: vi.fn().mockResolvedValue({
          success: true,
          data: {
            enrichment_id: 'mock-enrichment-id',
            updates: [],
            relations: [],
          },
        }),
        confirmEnrichment: vi.fn().mockResolvedValue({ success: true }),
        session: {
          saveMessage: vi.fn().mockResolvedValue({ success: true }),
          loadHistory: vi.fn().mockResolvedValue({ success: true, data: [] }),
        },
      },

      // Events - KG event system only
      on: vi.fn(),
      off: vi.fn(),
      removeAllListeners: vi.fn(),
    },
    writable: true,
    configurable: true,
  });

  // NO window.api - Pure KG-first approach only
}

// ── RTL Cleanup ──────────────────────────────────────────────────────────────
afterEach(() => {
  cleanup();
});
