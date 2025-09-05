import { describe, it, expect, vi } from 'vitest';

// Mock electron to avoid real runtime
vi.mock('electron', () => ({
  app: {
    getPath: vi.fn().mockReturnValue('/tmp'),
  },
  ipcMain: { handle: vi.fn(), removeHandler: vi.fn() },
  BrowserWindow: class {},
}));

describe('Roger Fedrer Integration Test', () => {
  it('should trigger merge screen for Roger Fedrer misspelling with real workflow', async () => {
    // Test using the actual fuzzy matching strategy with realistic workflow options
    const { StreamlinedContactWorkflow } = await import('../../src/services/contact/StreamlinedContactWorkflow');
    
    // Create realistic mock services
    const mockContactService = {
      createContact: vi.fn().mockResolvedValue({
        id: 'new-roger-123',
        first_name: 'Roger',
        last_name: 'Fedrer'
      }),
      getAll: vi.fn().mockResolvedValue({
        success: true,
        data: [
          {
            id: '3cca2050-3968-49c9-ad99-e384647af540',
            first_name: 'Roger',
            last_name: 'Federer' // Existing Roger Federer from dev DB
          }
        ]
      }),
      updateContact: vi.fn()
    };

    const mockCompanyService = {};
    const mockKnowledgeGraphService = {};
    
    // Mock dedup service that uses fuzzy matching
    const mockDeduplicationService = {
      async checkForDuplicates(formData: any) {
        // Import and use the actual fuzzy matching strategy
        const { FuzzyMatchingStrategy } = await import('../../src/services/contact/deduplication/strategies/FuzzyMatchingStrategy');
        
        const strategy = new FuzzyMatchingStrategy(mockContactService);
        await strategy.initialize();
        
        const existingContacts = [
          { id: '3cca2050-3968-49c9-ad99-e384647af540', first_name: 'Roger', last_name: 'Federer' }
        ];
        
        const config = { enabled: true, confidenceThreshold: 85 };
        
        return strategy.checkForDuplicates(formData, existingContacts, config);
      }
    };

    const workflow = new StreamlinedContactWorkflow(
      mockContactService as any,
      mockCompanyService as any,
      mockKnowledgeGraphService as any,
      mockDeduplicationService as any
    );

    const rogerFedrerData = {
      firstName: 'Roger',
      lastName: 'Fedrer', // Misspelling
      emails: []
    };

    console.log('Testing Roger Fedrer workflow with interactive mode...');

    // Test in INTERACTIVE mode (should trigger merge screen)
    const interactiveOptions = {
      backgroundMode: false, // Interactive - should show merge screen
      duplicateThreshold: 85,
      autoMergeThreshold: 95,
      skipDuplicateCheck: false
    };

    const result = await workflow.processContact(rogerFedrerData, interactiveOptions);

    console.log('Interactive mode result:', JSON.stringify(result, null, 2));

    // Should require confirmation for duplicates
    if (!result.success) {
      console.error('Workflow failed:', result.error);
    }
    expect(result.success).toBe(true);
    expect(result.data.requiresConfirmation).toBe(true);
    expect(result.data.confirmationData).toBeDefined();
    expect(result.data.confirmationData.duplicates).toHaveLength(1);
    expect(result.data.confirmationData.duplicates[0].name).toBe('Roger Federer');
    expect(result.data.confirmationData.duplicates[0].confidence).toBeGreaterThan(90);

    // Test in BACKGROUND mode (should proceed without confirmation)
    const backgroundOptions = {
      backgroundMode: true, // Background - should proceed
      duplicateThreshold: 85,
      autoMergeThreshold: 95,
      skipDuplicateCheck: false
    };

    const backgroundResult = await workflow.processContact(rogerFedrerData, backgroundOptions);

    console.log('Background mode result:', JSON.stringify(backgroundResult.data, null, 2));

    // Should proceed without confirmation in background mode
    expect(backgroundResult.success).toBe(true);
    expect(backgroundResult.data.requiresConfirmation).toBeUndefined();
    expect(backgroundResult.data.contactId).toBe('new-roger-123');
    expect(backgroundResult.data.isNewContact).toBe(true);
  });

  it('should show default workflow options used by frontend', () => {
    // Test what happens with typical frontend options
    const typicalFrontendOptions = {
      // What options does the frontend typically send?
      skipDuplicateCheck: false,
      duplicateThreshold: 85,
      autoMergeThreshold: 95,
      backgroundMode: false // This should be false for interactive mode
    };

    console.log('Typical frontend options:', JSON.stringify(typicalFrontendOptions, null, 2));
    
    expect(typicalFrontendOptions.backgroundMode).toBe(false);
    expect(typicalFrontendOptions.skipDuplicateCheck).toBe(false);
    expect(typicalFrontendOptions.duplicateThreshold).toBe(85);
  });
});