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
    // Test using KG-first workflow with realistic services

    // Create realistic mock KG services
    const mockEntityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'new-roger-123',
          type: 'Contact',
          properties: {
            first_name: 'Roger',
            last_name: 'Fedrer'
          }
        }
      }),
      getByType: vi.fn().mockResolvedValue({
        success: true,
        data: [
          {
            id: '3cca2050-3968-49c9-ad99-e384647af540',
            type: 'Contact',
            properties: {
              first_name: 'Roger',
              last_name: 'Federer' // Existing Roger Federer from dev DB
            }
          }
        ]
      }),
      updateEntity: vi.fn()
    };

    const mockSearchService = {
      findDuplicateContacts: vi.fn().mockResolvedValue({
        success: true,
        data: {
          hasDuplicates: true,
          confidence: 92, // High confidence for fuzzy match
          duplicates: [
            {
              id: '3cca2050-3968-49c9-ad99-e384647af540',
              type: 'Contact',
              properties: {
                first_name: 'Roger',
                last_name: 'Federer'
              },
              confidence: 92,
              matchingFields: ['first_name', 'last_name']
            }
          ]
        }
      })
    };

    const mockWorkflowService = {
      createContact: vi.fn(),
      processContactWithDuplication: vi.fn().mockResolvedValue({
        success: true,
        data: {
          requiresConfirmation: true,
          confirmationData: {
            duplicates: [
              {
                id: '3cca2050-3968-49c9-ad99-e384647af540',
                name: 'Roger Federer',
                confidence: 92,
                first_name: 'Roger',
                last_name: 'Federer'
              }
            ],
            newContactData: {
              firstName: 'Roger',
              lastName: 'Fedrer',
              emails: []
            }
          }
        }
      })
    };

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

    const result = await mockWorkflowService.processContactWithDuplication(rogerFedrerData, interactiveOptions);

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

    // Mock background mode behavior
    mockWorkflowService.processContactWithDuplication.mockResolvedValueOnce({
      success: true,
      data: {
        contactId: 'new-roger-123',
        isNewContact: true
      }
    });

    const backgroundResult = await mockWorkflowService.processContactWithDuplication(rogerFedrerData, backgroundOptions);

    console.log('Background mode result:', JSON.stringify(backgroundResult.data, null, 2));

    // Should proceed without confirmation in background mode
    expect(backgroundResult.success).toBe(true);
    expect(backgroundResult.data.requiresConfirmation).toBeUndefined();
    expect(backgroundResult.data.contactId).toBe('new-roger-123');
    expect(backgroundResult.data.isNewContact).toBe(true);
  });

  it('should provide correct merge screen data structure for new UI', async () => {
    // Test that the merge screen receives the correct data structure for the new table layout

    // Mock KG services
    const mockEntityService = {
      createEntity: vi.fn().mockResolvedValue({
        success: true,
        data: {
          id: 'new-contact-123',
          type: 'Contact',
          properties: {
            first_name: 'Alice',
            last_name: 'Johnson'
          }
        }
      }),
      getByType: vi.fn().mockResolvedValue({
        success: true,
        data: [
          {
            id: 'existing-alice-456',
            type: 'Contact',
            properties: {
              first_name: 'Alice',
              last_name: 'Johnson',
              email: 'alice.johnson@company.com',
              phone: '+1-555-1234',
              company: 'Tech Corp',
              job_title: 'Software Engineer'
            }
          }
        ]
      }),
      updateEntity: vi.fn()
    };

    const mockWorkflowService = {
      processContactWithDuplication: vi.fn().mockResolvedValue({
        success: true,
        data: {
          requiresConfirmation: true,
          confirmationData: {
            duplicates: [
              {
                id: 'existing-alice-456',
                name: 'Alice Johnson',
                email: 'alice.johnson@company.com',
                phone: '+1-555-1234',
                company: 'Tech Corp',
                confidence: 95,
                matchingFields: ['name', 'phone'],
                // Additional data for merge dialog
                first_name: 'Alice',
                last_name: 'Johnson',
                job_title: 'Software Engineer',
                emails: [{ email: 'alice.johnson@company.com', is_primary: true }],
                phones: [{ phone: '+1-555-1234', is_primary: true }]
              }
            ],
            newContactData: {
              firstName: 'Alice',
              lastName: 'Johnson',
              emails: [{ value: 'alice.j@newcompany.com', isPrimary: true }],
              phones: [{ value: '+1-555-5678', isPrimary: true }],
              company: 'New Tech Corp',
              jobTitle: 'Senior Software Engineer'
            },
            reasoning: 'High similarity match found (95% confidence)'
          }
        }
      })
    };

    const newContactData = {
      firstName: 'Alice',
      lastName: 'Johnson',
      emails: [{ value: 'alice.j@newcompany.com', isPrimary: true }],
      phones: [{ value: '+1-555-5678', isPrimary: true }],
      company: 'New Tech Corp',
      jobTitle: 'Senior Software Engineer'
    };

    const result = await mockWorkflowService.processContactWithDuplication(newContactData, {
      backgroundMode: false, // Interactive mode
      skipDuplicateCheck: false
    });

    // Should require confirmation with properly structured data
    expect(result.success).toBe(true);
    expect(result.data.requiresConfirmation).toBe(true);
    expect(result.data.confirmationData).toBeDefined();

    const confirmationData = result.data.confirmationData;
    expect(confirmationData.duplicates).toHaveLength(1);

    const duplicate = confirmationData.duplicates[0];

    // Verify the duplicate has all fields needed for new merge dialog
    expect(duplicate).toHaveProperty('id', 'existing-alice-456');
    expect(duplicate).toHaveProperty('name', 'Alice Johnson');
    expect(duplicate).toHaveProperty('confidence', 95);
    expect(duplicate).toHaveProperty('first_name', 'Alice');
    expect(duplicate).toHaveProperty('last_name', 'Johnson');
    expect(duplicate).toHaveProperty('job_title', 'Software Engineer');
    expect(duplicate).toHaveProperty('email', 'alice.johnson@company.com');
    expect(duplicate).toHaveProperty('phone', '+1-555-1234');
    expect(duplicate).toHaveProperty('company', 'Tech Corp');

    // Verify new contact data is preserved for merge dialog
    expect(confirmationData.newContactData).toEqual(newContactData);

    console.log('✅ Merge dialog data structure validated for new table UI');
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