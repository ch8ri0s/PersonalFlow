import { describe, it, expect, vi, beforeEach } from 'vitest';

describe('Merge Screen Threshold Logic', () => {
  let mockContactService: any;
  let mockDeduplicationService: any;

  beforeEach(() => {
    mockContactService = {
      createContact: vi.fn(),
      getAll: vi.fn().mockResolvedValue({ success: true, data: [] }),
      updateContact: vi.fn()
    };

    mockDeduplicationService = {
      checkForDuplicates: vi.fn()
    };
  });

  it('triggers merge screen when confidence is between threshold and autoMergeThreshold in interactive mode', async () => {
    const { StreamlinedContactWorkflow } = await import('../../../src/services/contact/StreamlinedContactWorkflow');

    // Mock duplicate detection with high confidence (should trigger merge screen)
    mockDeduplicationService.checkForDuplicates.mockResolvedValue({
      hasDuplicates: true,
      confidence: 90, // Between 85 (threshold) and 95 (autoMergeThreshold)
      possibleDuplicates: [
        {
          id: 'existing-123',
          first_name: 'John',
          last_name: 'Doe',
          confidence: 90,
          email: 'john.existing@example.com',
          phone: '+1-555-000-0000',
          company: 'Existing Corp',
          job_title: 'Manager'
        },
        {
          id: 'existing-456', 
          first_name: 'Jonathan',
          last_name: 'Doe',
          confidence: 85,
          email: 'jonathan@example.com',
          phone: '+1-555-111-1111',
          company: 'Other Corp',
          job_title: 'Developer'
        }
      ]
    });

    const workflow = new StreamlinedContactWorkflow(
      mockContactService,
      {} as any, // companyService
      {} as any, // knowledgeGraphService  
      mockDeduplicationService
    );

    const streamlinedData = {
      firstName: 'John',
      lastName: 'Doe',
      emails: [{ value: 'john.new@example.com', isPrimary: true }]
    };

    const workflowOptions = {
      backgroundMode: false, // Interactive mode - should show merge screen
      duplicateThreshold: 85,
      autoMergeThreshold: 95
    };

    const result = await workflow.processContact(streamlinedData, workflowOptions);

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
    const { StreamlinedContactWorkflow } = await import('../../../src/services/contact/StreamlinedContactWorkflow');

    // Mock very high confidence duplicate
    mockDeduplicationService.checkForDuplicates.mockResolvedValue({
      hasDuplicates: true,
      confidence: 98, // Above 95 (autoMergeThreshold)
      possibleDuplicates: [{
        id: 'existing-999',
        first_name: 'John',
        last_name: 'Doe',
        confidence: 98,
        email: 'john@example.com'
      }]
    });

    mockContactService.updateContact.mockResolvedValue({
      id: 'existing-999',
      first_name: 'John',
      last_name: 'Doe'
    });

    const workflow = new StreamlinedContactWorkflow(
      mockContactService,
      {} as any,
      {} as any,
      mockDeduplicationService
    );

    const result = await workflow.processContact(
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
    const { StreamlinedContactWorkflow } = await import('../../../src/services/contact/StreamlinedContactWorkflow');

    // Mock low confidence duplicate
    mockDeduplicationService.checkForDuplicates.mockResolvedValue({
      hasDuplicates: true,
      confidence: 70, // Below 85 threshold
      possibleDuplicates: [{
        id: 'weak-match',
        confidence: 70,
        first_name: 'Jane',
        last_name: 'Smith'
      }]
    });

    mockContactService.createContact.mockResolvedValue({
      id: 'new-contact-123',
      first_name: 'John',
      last_name: 'Doe'
    });

    const workflow = new StreamlinedContactWorkflow(
      mockContactService,
      {} as any,
      {} as any,
      mockDeduplicationService
    );

    const result = await workflow.processContact(
      { firstName: 'John', lastName: 'Doe' },
      { backgroundMode: false, duplicateThreshold: 85, autoMergeThreshold: 95 }
    );

    expect(result.success).toBe(true);
    expect(result.data.contactId).toBe('new-contact-123');
    expect(result.data.isNewContact).toBe(true);
    expect(result.data.requiresConfirmation).toBeUndefined(); // No confirmation needed
  });

  it('proceeds in background mode even with medium confidence duplicates', async () => {
    const { StreamlinedContactWorkflow } = await import('../../../src/services/contact/StreamlinedContactWorkflow');

    // Mock medium confidence duplicate
    mockDeduplicationService.checkForDuplicates.mockResolvedValue({
      hasDuplicates: true,
      confidence: 90,
      possibleDuplicates: [{ id: 'dup', confidence: 90 }]
    });

    mockContactService.createContact.mockResolvedValue({
      id: 'bg-contact-123',
      first_name: 'John',
      last_name: 'Doe'
    });

    const workflow = new StreamlinedContactWorkflow(
      mockContactService,
      {} as any,
      {} as any,
      mockDeduplicationService
    );

    const result = await workflow.processContact(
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