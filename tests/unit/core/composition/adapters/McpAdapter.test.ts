import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../../src/services/kg/NoteFileService', () => ({
  NoteFileService: class MockNoteFileService {
    constructor(public notesDir: string) {}
  },
}));

import { McpAdapter } from '../../../../../src/core/composition/adapters/McpAdapter';
import type { SharedServices } from '../../../../../src/core/composition/types';

describe('McpAdapter', () => {
  const fakeShared: SharedServices = {
    infrastructure: {
      db: {} as any,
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

  it('returns McpServices with all shared services plus noteFileService', async () => {
    const adapter = new McpAdapter();
    const result = await adapter.bootstrap(fakeShared, '/tmp/notes');

    // Shared services are preserved
    expect(result.infrastructure).toBe(fakeShared.infrastructure);
    expect(result.kgCore).toBe(fakeShared.kgCore);
    expect(result.workflows).toBe(fakeShared.workflows);
    expect(result.userSettings).toBe(fakeShared.userSettings);

    // noteFileService is added
    expect(result.noteFileService).toBeDefined();
  });

  it('creates noteFileService with the given notesDir', async () => {
    const adapter = new McpAdapter();
    const result = await adapter.bootstrap(fakeShared, '/custom/notes/path');

    // The mock stores notesDir as a public property
    expect((result.noteFileService as any).notesDir).toBe('/custom/notes/path');
  });
});
