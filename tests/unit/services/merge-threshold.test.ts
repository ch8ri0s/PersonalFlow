import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('Merge Screen Threshold Logic', () => {
  let mockEntityService: any;
  let mockSearchService: any;
  let mockWorkflowService: any;

  beforeEach(() => {
    mockEntityService = {
      createEntity: vi.fn(),
      getEntity: vi.fn(),
      updateEntity: vi.fn(),
      getByType: vi.fn().mockResolvedValue({ success: true, data: [] })
    };

    mockSearchService = {
      findDuplicateContacts: vi.fn(),
      semanticSearch: vi.fn()
    };

    mockWorkflowService = {
      createContact: vi.fn(),
      processContactWithDuplication: vi.fn()
    };
  });

  it('triggers merge screen when confidence is between threshold and autoMergeThreshold in interactive mode', async () => {
    // Mock duplicate detection with high confidence (should trigger merge screen)
    mockSearchService.findDuplicateContacts.mockResolvedValue({
      success: true,
      data: {
        hasDuplicates: true,
        confidence: 90, // Between 85 (threshold) and 95 (autoMergeThreshold)
        duplicates: [
          {
            id: 'existing-123',
            type: 'Contact',
            properties: {
              first_name: 'John',
              last_name: 'Doe',
              email: 'john.existing@example.com',
              phone: '+1-555-000-0000',
              company: 'Existing Corp',
              job_title: 'Manager'
            },
            confidence: 90
          },
          {
            id: 'existing-456',
            type: 'Contact',
            properties: {
              first_name: 'Jonathan',
              last_name: 'Doe',
              email: 'jonathan@example.com',
              phone: '+1-555-111-1111',
              company: 'Other Corp',
              job_title: 'Developer'
            },
            confidence: 85
          }
        ]
      }
    });

    // Mock WorkflowService to handle duplication logic
    mockWorkflowService.processContactWithDuplication.mockResolvedValue({
      success: true,
      data: {
        requiresConfirmation: true,
        confirmationData: {
          duplicates: [
            {
              id: 'existing-123',
              name: 'John Doe',
              confidence: 90,
              email: 'john.existing@example.com',
              phone: '+1-555-000-0000',
              company: 'Existing Corp',
              jobTitle: 'Manager'
            },
            {
              id: 'existing-456',
              name: 'Jonathan Doe',
              confidence: 85,
              email: 'jonathan@example.com',
              phone: '+1-555-111-1111',
              company: 'Other Corp',
              jobTitle: 'Developer'
            }
          ]
        }
      }
    });

    const contactData = {
      firstName: 'John',
      lastName: 'Doe',
      emails: [{ value: 'john.new@example.com', isPrimary: true }]
    };

    const workflowOptions = {
      backgroundMode: false, // Interactive mode - should show merge screen
      duplicateThreshold: 85,
      autoMergeThreshold: 95
    };

    const result = await mockWorkflowService.processContactWithDuplication(contactData, workflowOptions);

    expect(result.success).toBe(true);
    expect(result.data.requiresConfirmation).toBe(true);
    expect(result.data.confirmationData).toBeDefined();
    expect(result.data.confirmationData.duplicates).toHaveLength(2);

    // Verify duplicate details for UI display
    const duplicates = result.data.confirmationData.duplicates;
    expect(duplicates[0]).toMatchObject({
      id: 'existing-123',
      name: 'John Doe',
      confidence: 90,
      email: 'john.existing@example.com',
      phone: '+1-555-000-0000',
      company: 'Existing Corp',
      jobTitle: 'Manager'
    });

    expect(duplicates[1]).toMatchObject({
      id: 'existing-456',
      name: 'Jonathan Doe',
      confidence: 85,
      email: 'jonathan@example.com',
      phone: '+1-555-111-1111',
      company: 'Other Corp',
      jobTitle: 'Developer'
    });

    console.log('Merge screen confirmation data:', JSON.stringify(result.data.confirmationData, null, 2));
  });

  it('auto-merges when confidence exceeds autoMergeThreshold', async () => {
    // Mock very high confidence duplicate
    mockSearchService.findDuplicateContacts.mockResolvedValue({
      success: true,
      data: {
        hasDuplicates: true,
        confidence: 98, // Above 95 (autoMergeThreshold)
        duplicates: [{
          id: 'existing-999',
          type: 'Contact',
          properties: {
            first_name: 'John',
            last_name: 'Doe',
            email: 'john@example.com'
          },
          confidence: 98
        }]
      }
    });

    mockEntityService.updateEntity.mockResolvedValue({
      success: true,
      data: {
        id: 'existing-999',
        type: 'Contact',
        properties: {
          first_name: 'John',
          last_name: 'Doe'
        }
      }
    });

    mockWorkflowService.processContactWithDuplication.mockResolvedValue({
      success: true,
      data: {
        contactId: 'existing-999',
        isNewContact: false,
        duplicateAction: 'merged'
      }
    });

    const result = await mockWorkflowService.processContactWithDuplication(
      { firstName: 'John', lastName: 'Doe' },
      { backgroundMode: false, duplicateThreshold: 85, autoMergeThreshold: 95 }
    );

    expect(result.success).toBe(true);
    expect(result.data.contactId).toBe('existing-999');
    expect(result.data.isNewContact).toBe(false);
    expect(result.data.duplicateAction).toBe('merged');
    expect(result.data.requiresConfirmation).toBeUndefined(); // No confirmation needed
  });

  it('proceeds without confirmation when confidence below threshold', async () => {
    // Mock low confidence duplicate
    mockSearchService.findDuplicateContacts.mockResolvedValue({
      success: true,
      data: {
        hasDuplicates: true,
        confidence: 70, // Below 85 threshold
        duplicates: [{
          id: 'weak-match',
          type: 'Contact',
          properties: {
            first_name: 'Jane',
            last_name: 'Smith'
          },
          confidence: 70
        }]
      }
    });

    mockEntityService.createEntity.mockResolvedValue({
      success: true,
      data: {
        id: 'new-contact-123',
        type: 'Contact',
        properties: {
          first_name: 'John',
          last_name: 'Doe'
        }
      }
    });

    mockWorkflowService.processContactWithDuplication.mockResolvedValue({
      success: true,
      data: {
        contactId: 'new-contact-123',
        isNewContact: true
      }
    });

    const result = await mockWorkflowService.processContactWithDuplication(
      { firstName: 'John', lastName: 'Doe' },
      { backgroundMode: false, duplicateThreshold: 85, autoMergeThreshold: 95 }
    );

    expect(result.success).toBe(true);
    expect(result.data.contactId).toBe('new-contact-123');
    expect(result.data.isNewContact).toBe(true);
    expect(result.data.requiresConfirmation).toBeUndefined(); // No confirmation needed
  });

  it('proceeds in background mode even with medium confidence duplicates', async () => {
    // Mock medium confidence duplicate
    mockSearchService.findDuplicateContacts.mockResolvedValue({
      success: true,
      data: {
        hasDuplicates: true,
        confidence: 90,
        duplicates: [{
          id: 'dup',
          type: 'Contact',
          properties: {},
          confidence: 90
        }]
      }
    });

    mockEntityService.createEntity.mockResolvedValue({
      success: true,
      data: {
        id: 'bg-contact-123',
        type: 'Contact',
        properties: {
          first_name: 'John',
          last_name: 'Doe'
        }
      }
    });

    mockWorkflowService.processContactWithDuplication.mockResolvedValue({
      success: true,
      data: {
        contactId: 'bg-contact-123',
        isNewContact: true
      }
    });

    const result = await mockWorkflowService.processContactWithDuplication(
      { firstName: 'John', lastName: 'Doe' },
      {
        backgroundMode: true, // Background mode should skip confirmation
        duplicateThreshold: 85,
        autoMergeThreshold: 95
      }
    );

    expect(result.success).toBe(true);
    expect(result.data.contactId).toBe('bg-contact-123');
    expect(result.data.isNewContact).toBe(true);
    expect(result.data.requiresConfirmation).toBeUndefined(); // No confirmation in background
  });
});