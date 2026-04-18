import { vi } from 'vitest';

/**
 * Setup window.kg API mocks for Knowledge Graph operations.
 * This mock provides the unified KG-first API for renderer process tests.
 */
export function setupKGMocks() {
  if (typeof window !== 'undefined') {
    // Mock Knowledge Graph API (window.kg) for renderer process tests
    Object.defineProperty(window, 'kg', {
      value: {
        // System operations
        isServicesReady: vi.fn().mockResolvedValue(true),
        system: vi.fn().mockResolvedValue({ success: true, data: {} }),

        // Generic invoke method for all KG operations
        invoke: vi.fn().mockResolvedValue({ success: true, data: {} }),

        // Legacy query method for backward compatibility
        query: vi.fn().mockResolvedValue({ success: true, data: {} }),

        // Core entity operations
        entity: {
          create: vi.fn().mockResolvedValue({
            success: true,
            data: { id: 'mock-entity-id', type: 'Contact' },
          }),
          get: vi.fn().mockResolvedValue({
            success: true,
            data: {
              id: 'mock-entity-id',
              entity_type: 'MockEntity',
              data: {},
            },
          }),
          update: vi
            .fn()
            .mockResolvedValue({
              success: true,
              data: { id: 'mock-entity-id' },
            }),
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
          get: vi.fn().mockResolvedValue({
            success: true,
            data: {
              id: 'mock-relation-id',
              source_id: 'mock-source',
              target_id: 'mock-target',
              relation_type: 'MockRelation',
            },
          }),
          delete: vi.fn().mockResolvedValue({ success: true, data: true }),
          traverse: vi.fn().mockResolvedValue({ success: true, data: [] }),
          network: vi.fn().mockResolvedValue({ success: true, data: [] }),
          getBatch: vi.fn().mockResolvedValue({ success: true, data: {} }),
        },

        // Unified search across all entities
        search: {
          semantic: vi.fn().mockResolvedValue({ success: true, data: [] }),
          byEmail: vi.fn().mockResolvedValue({ success: true, data: [] }),
          byPhone: vi.fn().mockResolvedValue({ success: true, data: [] }),
          duplicates: vi.fn().mockResolvedValue({ success: true, data: [] }),
          fullText: vi.fn().mockResolvedValue({ success: true, data: [] }),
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
          extractEntities: vi
            .fn()
            .mockResolvedValue({ success: true, data: [] }),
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

        // User management through KG
        user: {
          getCurrent: vi
            .fn()
            .mockResolvedValue({ success: true, data: { id: 'mock-user-id' } }),
          update: vi.fn().mockResolvedValue({ success: true, data: undefined }),
          getPreferences: vi
            .fn()
            .mockResolvedValue({ success: true, data: {} }),
          setPreference: vi
            .fn()
            .mockResolvedValue({ success: true, data: undefined }),
        },

        // Version management — versionDirectClient wraps via transformIPCResponse
        version: {
          getInfo: vi.fn().mockResolvedValue({
            success: true,
            data: {
              version: '1.0.0',
              isDev: false,
              platform: 'darwin',
              electronVersion: '22.0.0',
              nodeVersion: '18.0.0',
            },
          }),
          check: vi.fn().mockResolvedValue({
            success: true,
            updateAvailable: false,
            latest: '1.0.0',
            current: '1.0.0',
          }),
          download: vi.fn().mockResolvedValue({ success: true }),
          install: vi.fn().mockResolvedValue({ success: true }),
          openReleases: vi.fn().mockResolvedValue({ success: true }),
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
    // Tests MUST use window.kg directly
  }
}
