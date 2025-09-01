import { describe, it, expect, beforeEach, vi } from 'vitest';
import { StreamlinedContactData, WorkflowOptions } from '../../src/renderer/src/components/contact/StreamlinedContactModal';

// Mock the IPC communication
const mockIpcInvoke = vi.fn();
(global as any).window = {
  api: {
    invoke: mockIpcInvoke
  }
};

// Import after setting up mocks
import { useStreamlinedWorkflow } from '../../src/renderer/src/hooks/useStreamlinedWorkflow';
import { renderHook, act } from '@testing-library/react';

// Mock unified mutation
vi.mock('../../src/renderer/src/hooks/useUnifiedData', () => ({
  useUnifiedMutation: () => ({
    mutate: mockIpcInvoke
  })
}));

describe('Streamlined Contact Workflow Integration', () => {
  const mockContactData: StreamlinedContactData = {
    firstName: 'Integration',
    lastName: 'Test',
    jobTitle: 'QA Engineer',
    company: 'Test Corp',
    notes: 'Created via integration test',
    emails: [{ value: 'integration@test.com', isPrimary: true }],
    phones: [{ value: '+1555000000', isPrimary: true }],
    linkedinUrl: 'https://linkedin.com/in/integrationtest'
  };

  const mockWorkflowOptions: WorkflowOptions = {
    backgroundMode: false,
    skipDuplicateCheck: false,
    showConfirmation: true,
    duplicateThreshold: 0.8,
    createMissingCompanies: true
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Contact Creation Workflow', () => {
    it('successfully creates contact through streamlined workflow', async () => {
      mockIpcInvoke.mockResolvedValueOnce({
        success: true,
        contactId: 'new-contact-123',
        data: { id: 'new-contact-123', ...mockContactData }
      });

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(mockContactData, mockWorkflowOptions);
      });

      expect(mockIpcInvoke).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: mockContactData,
          workflowOptions: mockWorkflowOptions
        }
      });

      expect(workflowResult).toEqual({
        success: true,
        contactId: 'new-contact-123'
      });
    });

    it('handles duplicate detection confirmation flow', async () => {
      const duplicateData = {
        id: 'duplicate-123',
        firstName: 'Integration',
        lastName: 'Test',
        email: 'integration@test.com',
        confidence: 0.85
      };

      mockIpcInvoke.mockResolvedValueOnce({
        success: true,
        requiresConfirmation: true,
        confirmationData: {
          duplicates: [duplicateData],
          message: 'Potential duplicate found'
        }
      });

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(mockContactData, mockWorkflowOptions);
      });

      expect(workflowResult).toEqual({
        success: true,
        requiresConfirmation: true,
        confirmationData: {
          duplicates: [duplicateData],
          message: 'Potential duplicate found'
        }
      });

      expect(result.current.showMergeDialog).toBe(true);
      expect(result.current.selectedDuplicate).toEqual(duplicateData);
    });

    it('handles workflow errors gracefully', async () => {
      mockIpcInvoke.mockRejectedValueOnce(new Error('Database connection failed'));

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(mockContactData, mockWorkflowOptions);
      });

      expect(workflowResult).toEqual({
        success: false,
        error: 'Database connection failed'
      });
    });
  });

  describe('Contact Update Workflow', () => {
    it('successfully updates contact through streamlined workflow', async () => {
      const contactId = 'existing-contact-456';
      const updatedData = {
        ...mockContactData,
        jobTitle: 'Senior QA Engineer'
      };

      mockIpcInvoke.mockResolvedValueOnce({
        success: true,
        data: { id: contactId, ...updatedData }
      });

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.updateContact(contactId, updatedData, mockWorkflowOptions);
      });

      expect(mockIpcInvoke).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'update',
        id: contactId,
        data: {
          streamlinedData: updatedData,
          workflowOptions: mockWorkflowOptions
        }
      });

      expect(workflowResult).toEqual({
        success: true,
        contactId: contactId
      });
    });

    it('handles update failures appropriately', async () => {
      const contactId = 'nonexistent-contact';
      mockIpcInvoke.mockRejectedValueOnce(new Error('Contact not found'));

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.updateContact(contactId, mockContactData, mockWorkflowOptions);
      });

      expect(workflowResult).toEqual({
        success: false,
        error: 'Contact not found'
      });
    });
  });

  describe('Background Mode Workflow', () => {
    it('processes contact in background mode with auto-confirmation', async () => {
      const backgroundOptions: WorkflowOptions = {
        ...mockWorkflowOptions,
        backgroundMode: true,
        showConfirmation: true
      };

      mockIpcInvoke.mockResolvedValueOnce({
        success: true,
        requiresConfirmation: true,
        confirmationData: {
          message: 'Auto-processing in background',
          autoConfirm: true
        }
      });

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.createContact(mockContactData, backgroundOptions);
      });

      // In background mode, confirmation timer should start
      expect(result.current.showConfirmation).toBe(true);
    });
  });

  describe('Gmail Suggestion Integration', () => {
    it('processes Gmail suggestion data correctly', async () => {
      const gmailSuggestionData: StreamlinedContactData = {
        firstName: 'Gmail',
        lastName: 'Suggestion',
        jobTitle: '',
        company: 'Google',
        notes: 'Gmail contact suggestion - 5 interactions, last contact: 1/15/2024',
        emails: [{ value: 'gmail.suggestion@google.com', isPrimary: true }],
        phones: [],
        linkedinUrl: undefined
      };

      mockIpcInvoke.mockResolvedValueOnce({
        success: true,
        contactId: 'gmail-contact-789',
        data: { id: 'gmail-contact-789', ...gmailSuggestionData }
      });

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(gmailSuggestionData, mockWorkflowOptions);
      });

      expect(mockIpcInvoke).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: gmailSuggestionData,
          workflowOptions: mockWorkflowOptions
        }
      });

      expect(workflowResult).toEqual({
        success: true,
        contactId: 'gmail-contact-789'
      });
    });
  });

  describe('Company Processing Integration', () => {
    it('handles company creation during contact workflow', async () => {
      const dataWithNewCompany = {
        ...mockContactData,
        company: 'Brand New Startup'
      };

      const optionsWithCompanyCreation: WorkflowOptions = {
        ...mockWorkflowOptions,
        createMissingCompanies: true
      };

      mockIpcInvoke.mockResolvedValueOnce({
        success: true,
        contactId: 'contact-with-new-company-999',
        companyCreated: true,
        companyId: 'new-company-888',
        data: { id: 'contact-with-new-company-999', ...dataWithNewCompany }
      });

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(dataWithNewCompany, optionsWithCompanyCreation);
      });

      expect(mockIpcInvoke).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: dataWithNewCompany,
          workflowOptions: optionsWithCompanyCreation
        }
      });

      expect(workflowResult).toEqual({
        success: true,
        contactId: 'contact-with-new-company-999'
      });
    });
  });

  describe('Error Recovery Workflows', () => {
    it('recovers from partial workflow failures', async () => {
      // First attempt fails
      mockIpcInvoke.mockRejectedValueOnce(new Error('Temporary network error'));
      
      // Second attempt succeeds
      mockIpcInvoke.mockResolvedValueOnce({
        success: true,
        contactId: 'recovered-contact-111',
        data: { id: 'recovered-contact-111', ...mockContactData }
      });

      const { result } = renderHook(() => useStreamlinedWorkflow());

      // First attempt
      let firstResult;
      await act(async () => {
        firstResult = await result.current.createContact(mockContactData, mockWorkflowOptions);
      });

      expect(firstResult).toEqual({
        success: false,
        error: 'Temporary network error'
      });

      // Retry
      let secondResult;
      await act(async () => {
        secondResult = await result.current.createContact(mockContactData, mockWorkflowOptions);
      });

      expect(secondResult).toEqual({
        success: true,
        contactId: 'recovered-contact-111'
      });
    });
  });

  describe('Performance and Concurrency', () => {
    it('handles concurrent contact creation requests', async () => {
      const contacts = [
        { ...mockContactData, firstName: 'Concurrent1' },
        { ...mockContactData, firstName: 'Concurrent2' },
        { ...mockContactData, firstName: 'Concurrent3' }
      ];

      // Mock responses for concurrent requests
      mockIpcInvoke
        .mockResolvedValueOnce({ success: true, contactId: 'concurrent-1' })
        .mockResolvedValueOnce({ success: true, contactId: 'concurrent-2' })
        .mockResolvedValueOnce({ success: true, contactId: 'concurrent-3' });

      const { result } = renderHook(() => useStreamlinedWorkflow());

      const promises = contacts.map(contact =>
        act(async () => {
          return await result.current.createContact(contact, mockWorkflowOptions);
        })
      );

      const results = await Promise.all(promises);

      expect(results).toEqual([
        { success: true, contactId: 'concurrent-1' },
        { success: true, contactId: 'concurrent-2' },
        { success: true, contactId: 'concurrent-3' }
      ]);

      expect(mockIpcInvoke).toHaveBeenCalledTimes(3);
    });
  });
});