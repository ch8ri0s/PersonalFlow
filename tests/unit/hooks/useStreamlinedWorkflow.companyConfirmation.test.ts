import { describe, it, expect, beforeEach, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useStreamlinedWorkflow } from '../../../src/renderer/src/hooks/domain/useStreamlinedWorkflow';
import { useUnifiedMutation } from '../../../src/renderer/src/hooks/domain/useUnifiedData';
import type {
  StreamlinedContactData,
  WorkflowOptions,
} from '../../../src/renderer/src/types/streamlinedContact';

vi.mock('../../../src/renderer/src/hooks/domain/useUnifiedData');

describe('useStreamlinedWorkflow - Company Confirmation', () => {
  let mockMutate: vi.Mock;

  const sampleContactData: StreamlinedContactData = {
    firstName: 'John',
    lastName: 'Doe',
    emails: [{ value: 'john@acmecorp.com', isPrimary: true }],
    jobTitle: 'Software Engineer',
  };

  const sampleWorkflowOptions: WorkflowOptions = {
    backgroundMode: false,
    skipDuplicateCheck: false,
    skipCompanyExtraction: false,
  };

  // Hand-written backend shape of sampleContactData — the hook must
  // transform the camelCase form data before submitting (backend Zod
  // expects emails as {address, is_primary, ...}).
  const sampleBackendData = {
    first_name: 'John',
    last_name: 'Doe',
    job_title: 'Software Engineer',
    company: '',
    notes: '',
    linkedin_url: '',
    emails: [
      {
        address: 'john@acmecorp.com',
        is_primary: true,
        type: 'work',
        is_verified: false,
      },
    ],
    phones: [],
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mockMutate = vi.fn();
    vi.mocked(useUnifiedMutation).mockReturnValue({
      mutate: mockMutate,
      loading: false,
      error: null,
    });
  });

  describe('Company Extraction Flow', () => {
    it('should show company dialog when company extraction requires confirmation', async () => {
      // Arrange
      const { result } = renderHook(() => useStreamlinedWorkflow());

      const mockResult = {
        success: true,
        contactId: '',
        requiresConfirmation: true,
        confirmationData: {
          companyExtraction: {
            extractedCompanies: [
              {
                name: 'Acme Corp',
                domain: 'acmecorp.com',
                confidence: 0.9,
                source: 'domain' as const,
                isExisting: false,
              },
            ],
          },
        },
      };

      mockMutate.mockResolvedValue(mockResult);

      // Act
      await act(async () => {
        await result.current.createContact(
          sampleContactData,
          sampleWorkflowOptions
        );
      });

      // Assert
      expect(result.current.showCompanyDialog).toBe(true);
      expect(result.current.companyExtractionData).toEqual(
        mockResult.confirmationData.companyExtraction
      );
      expect(result.current.showConfirmation).toBe(false);
      expect(result.current.showMergeDialog).toBe(false);
    });

    it('should prioritize company dialog over duplicate dialog when both are present', async () => {
      // Arrange
      const { result } = renderHook(() => useStreamlinedWorkflow());

      const mockResult = {
        success: true,
        contactId: '',
        requiresConfirmation: true,
        confirmationData: {
          companyExtraction: {
            extractedCompanies: [
              {
                name: 'Acme Corp',
                domain: 'acmecorp.com',
                confidence: 0.9,
                source: 'domain' as const,
                isExisting: false,
              },
            ],
          },
          duplicates: [
            {
              id: 'dup-1',
              name: 'John Doe',
              confidence: 85,
            },
          ],
        },
      };

      mockMutate.mockResolvedValue(mockResult);

      // Act
      await act(async () => {
        await result.current.createContact(
          sampleContactData,
          sampleWorkflowOptions
        );
      });

      // Assert
      expect(result.current.showCompanyDialog).toBe(true);
      expect(result.current.showMergeDialog).toBe(false);
      expect(result.current.showConfirmation).toBe(false);
    });

    it('should show merge dialog when only duplicates are found', async () => {
      // Arrange
      const { result } = renderHook(() => useStreamlinedWorkflow());

      const mockResult = {
        success: true,
        contactId: '',
        requiresConfirmation: true,
        confirmationData: {
          duplicates: [
            {
              id: 'dup-1',
              name: 'John Doe',
              confidence: 85,
            },
          ],
        },
      };

      mockMutate.mockResolvedValue(mockResult);

      // Act
      await act(async () => {
        await result.current.createContact(
          sampleContactData,
          sampleWorkflowOptions
        );
      });

      // Assert
      expect(result.current.showMergeDialog).toBe(true);
      expect(result.current.showCompanyDialog).toBe(false);
      expect(result.current.showConfirmation).toBe(false);
    });
  });

  describe('Company Confirmation Actions', () => {
    it('should handle company creation confirmation', async () => {
      // Arrange
      const { result } = renderHook(() => useStreamlinedWorkflow());

      const companyDecision = {
        action: 'create' as const,
        companyName: 'New Company Inc',
      };

      const mockResult = {
        success: true,
        contactId: 'contact-123',
        companyId: 'company-456',
        isNewCompany: true,
      };

      mockMutate.mockResolvedValue(mockResult);

      // Act
      await act(async () => {
        await result.current.handleCompanyConfirmation(
          sampleContactData,
          companyDecision,
          sampleWorkflowOptions
        );
      });

      // Assert
      expect(mockMutate).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'companyConfirmation',
        data: {
          contactData: sampleBackendData,
          companyDecision,
          workflowOptions: sampleWorkflowOptions,
        },
      });
    });

    it('should handle company selection confirmation', async () => {
      // Arrange
      const { result } = renderHook(() => useStreamlinedWorkflow());

      const companyDecision = {
        action: 'select' as const,
        companyId: 'existing-company-789',
      };

      const mockResult = {
        success: true,
        contactId: 'contact-123',
        companyId: 'existing-company-789',
        isNewCompany: false,
      };

      mockMutate.mockResolvedValue(mockResult);

      // Act
      await act(async () => {
        await result.current.handleCompanyConfirmation(
          sampleContactData,
          companyDecision,
          sampleWorkflowOptions
        );
      });

      // Assert
      expect(mockMutate).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'companyConfirmation',
        data: {
          contactData: sampleBackendData,
          companyDecision,
          workflowOptions: sampleWorkflowOptions,
        },
      });
    });

    it('should handle skip company confirmation', async () => {
      // Arrange
      const { result } = renderHook(() => useStreamlinedWorkflow());

      const companyDecision = {
        action: 'skip' as const,
      };

      const mockResult = {
        success: true,
        contactId: 'contact-123',
        companyAction: 'none',
      };

      mockMutate.mockResolvedValue(mockResult);

      // Act
      await act(async () => {
        await result.current.handleCompanyConfirmation(
          sampleContactData,
          companyDecision,
          sampleWorkflowOptions
        );
      });

      // Assert
      expect(mockMutate).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'companyConfirmation',
        data: {
          contactData: sampleBackendData,
          companyDecision,
          workflowOptions: sampleWorkflowOptions,
        },
      });
    });

    it('should reset workflow state after successful company confirmation', async () => {
      // Arrange
      const { result } = renderHook(() => useStreamlinedWorkflow());

      // Set some initial state
      act(() => {
        result.current.setShowCompanyDialog(true);
        result.current.setCompanyExtractionData({
          extractedCompanies: [
            {
              name: 'Test Company',
              confidence: 0.8,
              source: 'domain' as const,
              isExisting: false,
            },
          ],
        });
      });

      const companyDecision = {
        action: 'create' as const,
        companyName: 'New Company Inc',
      };

      const mockResult = {
        success: true,
        contactId: 'contact-123',
      };

      mockMutate.mockResolvedValue(mockResult);

      // Act
      await act(async () => {
        await result.current.handleCompanyConfirmation(
          sampleContactData,
          companyDecision,
          sampleWorkflowOptions
        );
      });

      // Assert
      expect(result.current.showCompanyDialog).toBe(false);
      expect(result.current.companyExtractionData).toBeNull();
      expect(result.current.showConfirmation).toBe(false);
      expect(result.current.showMergeDialog).toBe(false);
    });

    it('should handle company confirmation errors gracefully', async () => {
      // Arrange
      const { result } = renderHook(() => useStreamlinedWorkflow());

      const companyDecision = {
        action: 'create' as const,
        companyName: 'New Company Inc',
      };

      const error = new Error('Company confirmation failed');
      mockMutate.mockRejectedValue(error);

      // Act & Assert
      await expect(
        act(async () => {
          await result.current.handleCompanyConfirmation(
            sampleContactData,
            companyDecision,
            sampleWorkflowOptions
          );
        })
      ).rejects.toThrow('Company confirmation failed');

      expect(result.current.isSubmitting).toBe(false);
    });
  });

  describe('State Management', () => {
    it('should properly manage company dialog state', () => {
      // Arrange
      const { result } = renderHook(() => useStreamlinedWorkflow());

      // Act & Assert
      expect(result.current.showCompanyDialog).toBe(false);
      expect(result.current.companyExtractionData).toBeNull();

      act(() => {
        result.current.setShowCompanyDialog(true);
        result.current.setCompanyExtractionData({
          extractedCompanies: [
            {
              name: 'Test Company',
              confidence: 0.8,
              source: 'domain' as const,
              isExisting: false,
            },
          ],
        });
      });

      expect(result.current.showCompanyDialog).toBe(true);
      expect(result.current.companyExtractionData).toBeDefined();
    });

    it('should reset all state when resetWorkflow is called', () => {
      // Arrange
      const { result } = renderHook(() => useStreamlinedWorkflow());

      // Set some state
      act(() => {
        result.current.setShowCompanyDialog(true);
        result.current.setShowConfirmation(true);
        result.current.setShowMergeDialog(true);
        result.current.setCompanyExtractionData({
          extractedCompanies: [
            {
              name: 'Test Company',
              confidence: 0.8,
              source: 'domain' as const,
              isExisting: false,
            },
          ],
        });
      });

      // Act
      act(() => {
        result.current.resetWorkflow();
      });

      // Assert
      expect(result.current.showCompanyDialog).toBe(false);
      expect(result.current.showConfirmation).toBe(false);
      expect(result.current.showMergeDialog).toBe(false);
      expect(result.current.companyExtractionData).toBeNull();
      expect(result.current.confirmationData).toBeNull();
      expect(result.current.selectedDuplicate).toBeNull();
    });
  });
});
