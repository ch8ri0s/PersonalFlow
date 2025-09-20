import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useStreamlinedWorkflow } from '../../../src/renderer/src/hooks/useStreamlinedWorkflow';
import type { StreamlinedContactData, WorkflowOptions } from '../../../src/renderer/src/components/contact/StreamlinedContactModal';

// Mock the useUnifiedMutation hook
vi.mock('../../../src/renderer/src/hooks/useUnifiedData', () => ({
  useUnifiedMutation: vi.fn(() => ({
    mutate: vi.fn(),
    loading: false,
    error: null
  }))
}));

// Mock logger
vi.mock('../../../src/renderer/src/utils/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    warn: vi.fn()
  }
}));

describe('useStreamlinedWorkflow', () => {
  let mockMutate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockMutate = vi.fn();
    const { useUnifiedMutation } = require('../../../src/renderer/src/hooks/useUnifiedData');
    useUnifiedMutation.mockReturnValue({
      mutate: mockMutate,
      loading: false,
      error: null
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  const sampleContactData: StreamlinedContactData = {
    firstName: 'Roger',
    lastName: 'Fedrer',
    emails: [{ value: 'roger.fedrer@example.com', isPrimary: true }],
    jobTitle: 'Tennis Player',
    company: 'ATP'
  };

  const sampleWorkflowOptions: WorkflowOptions = {
    backgroundMode: false,
    skipDuplicateCheck: false,
    skipCompanyExtraction: false,
    createMissingCompanies: true
  };

  describe('createContact', () => {
    it('should successfully create contact without confirmation', async () => {
      const mockResult = {
        success: true,
        contactId: 'contact-123',
        requiresConfirmation: false
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(sampleContactData, sampleWorkflowOptions);
      });

      expect(mockMutate).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: sampleContactData,
          workflowOptions: sampleWorkflowOptions
        }
      });

      expect(workflowResult).toEqual({
        success: true,
        contactId: 'contact-123',
        requiresConfirmation: false
      });

      expect(result.current.isSubmitting).toBe(false);
    });

    it('should handle Roger Fedrer duplicate detection with confirmation', async () => {
      const mockResult = {
        success: true,
        contactId: '',
        requiresConfirmation: true,
        confirmationData: {
          duplicates: [{
            id: 'roger-federer-existing',
            name: 'Roger Federer',
            confidence: 97,
            email: 'roger.federer@atp.com'
          }]
        }
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(sampleContactData, sampleWorkflowOptions);
      });

      expect(workflowResult).toEqual({
        success: true,
        contactId: '',
        requiresConfirmation: true,
        confirmationData: mockResult.confirmationData
      });

      // Should show merge dialog with duplicate
      expect(result.current.showMergeDialog).toBe(true);
      expect(result.current.selectedDuplicate).toEqual({
        id: 'roger-federer-existing',
        name: 'Roger Federer',
        confidence: 97,
        email: 'roger.federer@atp.com'
      });
    });

    it('should handle contact creation failure', async () => {
      const mockError = new Error('Required services not available for streamlined contact workflow');
      mockMutate.mockRejectedValue(mockError);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(sampleContactData, sampleWorkflowOptions);
      });

      expect(workflowResult).toEqual({
        success: false,
        error: 'Required services not available for streamlined contact workflow'
      });

      expect(result.current.isSubmitting).toBe(false);
    });

    it('should handle null result from mutation', async () => {
      mockMutate.mockResolvedValue(null);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(sampleContactData, sampleWorkflowOptions);
      });

      expect(workflowResult).toEqual({
        success: false,
        error: 'Failed to create contact'
      });
    });

    it('should show simple confirmation dialog when no duplicates', async () => {
      const mockResult = {
        success: true,
        contactId: '',
        requiresConfirmation: true,
        confirmationData: {
          // No duplicates array
          companyCreated: {
            id: 'company-123',
            name: 'ATP'
          }
        }
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.createContact(sampleContactData, sampleWorkflowOptions);
      });

      expect(result.current.showConfirmation).toBe(true);
      expect(result.current.showMergeDialog).toBe(false);
    });
  });

  describe('updateContact', () => {
    it('should successfully update contact', async () => {
      const mockResult = {
        success: true,
        contactId: 'contact-123'
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.updateContact('contact-123', sampleContactData, sampleWorkflowOptions);
      });

      expect(mockMutate).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'update',
        id: 'contact-123',
        data: {
          streamlinedData: sampleContactData,
          workflowOptions: sampleWorkflowOptions
        }
      });

      expect(workflowResult).toEqual({
        success: true,
        contactId: 'contact-123'
      });
    });

    it('should handle update failure', async () => {
      mockMutate.mockResolvedValue(null);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.updateContact('contact-123', sampleContactData, sampleWorkflowOptions);
      });

      expect(workflowResult).toEqual({
        success: false,
        error: 'Failed to update contact'
      });
    });
  });

  describe('handleConfirmationProceed', () => {
    it('should create contact with skipDuplicateCheck=true', async () => {
      const mockResult = {
        success: true,
        contactId: 'contact-123'
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.handleConfirmationProceed(sampleContactData, sampleWorkflowOptions);
      });

      expect(mockMutate).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: sampleContactData,
          workflowOptions: {
            ...sampleWorkflowOptions,
            skipDuplicateCheck: true
          }
        }
      });

      // Should reset workflow state
      expect(result.current.showConfirmation).toBe(false);
      expect(result.current.showMergeDialog).toBe(false);
    });

    it('should handle confirmation proceed failure', async () => {
      const mockError = new Error('Database connection failed');
      mockMutate.mockRejectedValue(mockError);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await expect(
        act(async () => {
          await result.current.handleConfirmationProceed(sampleContactData, sampleWorkflowOptions);
        })
      ).rejects.toThrow('Database connection failed');
    });
  });

  describe('handleMergeComplete', () => {
    it('should create contact with merged data', async () => {
      const mergedData: StreamlinedContactData = {
        firstName: 'Roger',
        lastName: 'Federer', // Corrected spelling
        emails: [
          { value: 'roger.fedrer@example.com', isPrimary: false },
          { value: 'roger.federer@atp.com', isPrimary: true }
        ],
        jobTitle: 'Tennis Player',
        company: 'ATP'
      };

      const mockResult = {
        success: true,
        contactId: 'contact-merged-123'
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.handleMergeComplete(mergedData, sampleWorkflowOptions);
      });

      expect(mockMutate).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: mergedData,
          workflowOptions: {
            ...sampleWorkflowOptions,
            skipDuplicateCheck: true
          }
        }
      });
    });
  });

  describe('handleMergeSkip', () => {
    it('should create contact ignoring duplicates', async () => {
      const mockResult = {
        success: true,
        contactId: 'contact-skip-123'
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.handleMergeSkip(sampleContactData, sampleWorkflowOptions);
      });

      expect(mockMutate).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: sampleContactData,
          workflowOptions: {
            ...sampleWorkflowOptions,
            skipDuplicateCheck: true
          }
        }
      });
    });
  });

  describe('timer management', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    afterEach(() => {
      vi.runOnlyPendingTimers();
      vi.useRealTimers();
    });

    it('should start confirmation timer in background mode', async () => {
      const mockResult = {
        success: true,
        contactId: '',
        requiresConfirmation: true,
        confirmationData: {
          companyCreated: { id: 'company-123', name: 'ATP' }
        }
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.createContact(sampleContactData, {
          ...sampleWorkflowOptions,
          backgroundMode: true
        });
      });

      expect(result.current.confirmationTimer).toBe(5);

      // Fast-forward 2 seconds
      act(() => {
        vi.advanceTimersByTime(2000);
      });

      expect(result.current.confirmationTimer).toBe(3);

      // Fast-forward to completion
      act(() => {
        vi.advanceTimersByTime(3000);
      });

      expect(result.current.confirmationTimer).toBe(0);
    });

    it('should stop timer when stopConfirmationTimer is called', async () => {
      const { result } = renderHook(() => useStreamlinedWorkflow());

      act(() => {
        result.current.startConfirmationTimer();
      });

      expect(result.current.confirmationTimer).toBe(5);

      act(() => {
        result.current.stopConfirmationTimer();
      });

      expect(result.current.confirmationTimer).toBe(null);
    });
  });

  describe('workflow state management', () => {
    it('should reset all workflow state', () => {
      const { result } = renderHook(() => useStreamlinedWorkflow());

      // Set some state
      act(() => {
        result.current.setShowConfirmation(true);
        result.current.setShowMergeDialog(true);
        result.current.setSelectedDuplicate({
          id: 'test',
          name: 'Test',
          confidence: 90
        });
        result.current.startConfirmationTimer();
      });

      // Reset workflow
      act(() => {
        result.current.resetWorkflow();
      });

      expect(result.current.showConfirmation).toBe(false);
      expect(result.current.showMergeDialog).toBe(false);
      expect(result.current.selectedDuplicate).toBe(null);
      expect(result.current.confirmationTimer).toBe(null);
    });
  });

  describe('edge cases', () => {
    it('should handle empty contact data', async () => {
      const emptyData: StreamlinedContactData = {
        firstName: '',
        lastName: ''
      };

      // This should likely fail validation at the service level
      const mockError = new Error('Validation failed: firstName and lastName are required');
      mockMutate.mockRejectedValue(mockError);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(emptyData, sampleWorkflowOptions);
      });

      expect(workflowResult).toEqual({
        success: false,
        error: 'Validation failed: firstName and lastName are required'
      });
    });

    it('should handle special characters in names', async () => {
      const specialCharData: StreamlinedContactData = {
        firstName: 'José María',
        lastName: 'García-Sánchez',
        emails: [{ value: 'jose.garcia@empresa.es', isPrimary: true }]
      };

      const mockResult = {
        success: true,
        contactId: 'contact-special-123'
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(specialCharData, sampleWorkflowOptions);
      });

      expect(workflowResult).toEqual({
        success: true,
        contactId: 'contact-special-123'
      });
    });

    it('should handle network timeout errors', async () => {
      const timeoutError = new Error('Network request timed out');
      timeoutError.name = 'TimeoutError';
      mockMutate.mockRejectedValue(timeoutError);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(sampleContactData, sampleWorkflowOptions);
      });

      expect(workflowResult).toEqual({
        success: false,
        error: 'Network request timed out'
      });
    });
  });
});