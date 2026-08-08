import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import {
  useStreamlinedWorkflow,
  computeEmailDiff,
  computePhoneDiff,
  toBackendStreamlinedData,
} from '../../../src/renderer/src/hooks/domain/useStreamlinedWorkflow';
import { useUnifiedMutation } from '../../../src/renderer/src/hooks/domain/useUnifiedData';
import type {
  StreamlinedContactData,
  WorkflowOptions,
} from '../../../src/renderer/src/types/streamlinedContact';
import type {
  EmailEntry,
  PhoneEntry,
} from '../../../src/renderer/src/types/domain/contact';

const mockWorkflowContactClient = vi.hoisted(() => ({
  updateContact: vi.fn(),
}));
const mockContactClient = vi.hoisted(() => ({
  changeCompany: vi.fn(),
}));

vi.mock('../../../src/renderer/src/ipc/clients', () => ({
  workflowContactClient: mockWorkflowContactClient,
  contactClient: mockContactClient,
}));

vi.mock('../../../src/renderer/src/hooks/domain/useUnifiedData');
vi.mock('../../../src/renderer/src/utils/logger');

describe('useStreamlinedWorkflow', () => {
  let mockMutate: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockMutate = vi.fn();
    vi.mocked(useUnifiedMutation).mockReturnValue({
      mutate: mockMutate,
      loading: false,
      error: null,
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  const sampleContactData: StreamlinedContactData = {
    firstName: 'Roger',
    lastName: 'Fedrer',
    emails: [{ value: 'roger.fedrer@example.com', isPrimary: true }],
    phones: [],
    jobTitle: 'Tennis Player',
    companyName: 'ATP',
  };

  const sampleWorkflowOptions: WorkflowOptions = {
    backgroundMode: false,
    skipDuplicateCheck: false,
    skipCompanyExtraction: false,
    createMissingCompanies: true,
  };

  // Hand-written backend shape of sampleContactData — every submit path
  // (createContact, handleConfirmationProceed, handleMergeSkip,
  // handleCompanyConfirmation) must send THIS, never the raw camelCase
  // form data, or the backend Zod schema rejects the payload.
  const sampleBackendData = {
    first_name: 'Roger',
    last_name: 'Fedrer',
    job_title: 'Tennis Player',
    company: 'ATP',
    notes: '',
    linkedin_url: '',
    emails: [
      {
        address: 'roger.fedrer@example.com',
        is_primary: true,
        type: 'work',
        is_verified: false,
      },
    ],
    phones: [],
  };

  describe('createContact', () => {
    it('should successfully create contact without confirmation', async () => {
      const mockResult = {
        success: true,
        contactId: 'contact-123',
        requiresConfirmation: false,
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(
          sampleContactData,
          sampleWorkflowOptions
        );
      });

      expect(mockMutate).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: {
            first_name: 'Roger',
            last_name: 'Fedrer',
            job_title: 'Tennis Player',
            company: 'ATP',
            notes: '',
            linkedin_url: '',
            emails: [
              {
                address: 'roger.fedrer@example.com',
                is_primary: true,
                type: 'work',
                is_verified: false,
              },
            ],
            phones: [],
          },
          workflowOptions: sampleWorkflowOptions,
        },
      });

      expect(workflowResult).toEqual({
        success: true,
        contactId: 'contact-123',
        requiresConfirmation: false,
      });

      expect(result.current.isSubmitting).toBe(false);
    });

    it('should handle Roger Fedrer duplicate detection with confirmation', async () => {
      const mockResult = {
        success: true,
        contactId: '',
        requiresConfirmation: true,
        confirmationData: {
          duplicates: [
            {
              id: 'roger-federer-existing',
              name: 'Roger Federer',
              confidence: 97,
              email: 'roger.federer@atp.com',
            },
          ],
        },
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(
          sampleContactData,
          sampleWorkflowOptions
        );
      });

      expect(workflowResult).toEqual({
        success: true,
        contactId: '',
        requiresConfirmation: true,
        confirmationData: mockResult.confirmationData,
      });

      // Should show merge dialog with duplicate
      expect(result.current.showMergeDialog).toBe(true);
      expect(result.current.selectedDuplicate).toEqual({
        id: 'roger-federer-existing',
        name: 'Roger Federer',
        confidence: 97,
        email: 'roger.federer@atp.com',
      });
    });

    it('should handle contact creation failure', async () => {
      const mockError = new Error(
        'Required services not available for streamlined contact workflow'
      );
      mockMutate.mockRejectedValue(mockError);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(
          sampleContactData,
          sampleWorkflowOptions
        );
      });

      expect(workflowResult).toEqual({
        success: false,
        error:
          'Required services not available for streamlined contact workflow',
      });

      expect(result.current.isSubmitting).toBe(false);
    });

    it('should handle null result from mutation', async () => {
      mockMutate.mockResolvedValue(null);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(
          sampleContactData,
          sampleWorkflowOptions
        );
      });

      expect(workflowResult).toEqual({
        success: false,
        error: 'contacts.workflow.failedToCreate',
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
            name: 'ATP',
          },
        },
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.createContact(
          sampleContactData,
          sampleWorkflowOptions
        );
      });

      expect(result.current.showConfirmation).toBe(true);
      expect(result.current.showMergeDialog).toBe(false);
    });

    it('should show company dialog when extracted companies exist', async () => {
      const mockResult = {
        success: true,
        contactId: '',
        requiresConfirmation: true,
        confirmationData: {
          companyExtraction: {
            extractedCompanies: [
              {
                id: 'company-existing',
                name: 'ATP Corp',
                domain: 'atp.com',
                confidence: 95,
                source: 'domain',
                isExisting: true,
              },
              {
                name: 'ATP Tennis',
                confidence: 75,
                source: 'signature',
                isExisting: false,
              },
            ],
          },
        },
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.createContact(
          sampleContactData,
          sampleWorkflowOptions
        );
      });

      expect(result.current.showCompanyDialog).toBe(true);
      expect(result.current.companyExtractionData).toEqual(
        mockResult.confirmationData.companyExtraction
      );
      // Should not show merge dialog when company extraction takes priority
      expect(result.current.showMergeDialog).toBe(false);
    });

    it('should select duplicate with highest confidence when multiple exist', async () => {
      const mockResult = {
        success: true,
        contactId: '',
        requiresConfirmation: true,
        confirmationData: {
          duplicates: [
            {
              id: 'dup-1',
              name: 'Roger F',
              confidence: 75,
              email: 'rf@test.com',
            },
            {
              id: 'dup-2',
              name: 'Roger Federer',
              confidence: 98,
              email: 'roger@atp.com',
            },
            {
              id: 'dup-3',
              name: 'R Federer',
              confidence: 85,
              email: 'rfed@example.com',
            },
          ],
        },
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.createContact(
          sampleContactData,
          sampleWorkflowOptions
        );
      });

      expect(result.current.showMergeDialog).toBe(true);
      expect(result.current.selectedDuplicate).toEqual({
        id: 'dup-2',
        name: 'Roger Federer',
        confidence: 98,
        email: 'roger@atp.com',
      });
    });
  });

  describe('updateContact', () => {
    it('should successfully update contact', async () => {
      mockWorkflowContactClient.updateContact.mockResolvedValue({
        success: true,
        data: { contact: { id: 'contact-123' } },
      });

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.updateContact(
          'contact-123',
          sampleContactData,
          sampleWorkflowOptions
        );
      });

      // Check the IPC client was called with camelCase keys and snake_case contactData values
      expect(mockWorkflowContactClient.updateContact).toHaveBeenCalledWith(
        expect.objectContaining({
          contactId: 'contact-123',
          contactData: expect.objectContaining({
            first_name: 'Roger',
            last_name: 'Fedrer',
            job_title: 'Tennis Player',
            company: 'ATP',
          }),
        })
      );

      expect(workflowResult).toEqual({
        success: true,
        contactId: 'contact-123',
      });
    });

    it('should send email/phone diffs when originalData is provided', async () => {
      mockWorkflowContactClient.updateContact.mockResolvedValue({
        success: true,
        data: { contact: { id: 'contact-123' } },
      });

      const originalData: Partial<StreamlinedContactData> = {
        firstName: 'Roger',
        lastName: 'Fedrer',
        emails: [
          {
            id: 'email-1',
            value: 'old@example.com',
            isPrimary: true,
            type: 'work',
          },
        ],
        phones: [
          { id: 'phone-1', value: '+123', isPrimary: true, type: 'mobile' },
        ],
      };

      const updatedData: StreamlinedContactData = {
        firstName: 'Roger',
        lastName: 'Fedrer',
        emails: [
          {
            id: 'email-1',
            value: 'new@example.com',
            isPrimary: true,
            type: 'work',
          },
          { value: 'added@example.com', isPrimary: false, type: 'personal' },
        ],
        phones: [],
        jobTitle: 'Tennis Player',
        companyName: 'ATP',
      };

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.updateContact(
          'contact-123',
          updatedData,
          sampleWorkflowOptions,
          originalData
        );
      });

      const call = mockWorkflowContactClient.updateContact.mock.calls[0][0];
      // Should have updated email (value changed)
      expect(call.updateEmails).toEqual([
        {
          id: 'email-1',
          address: 'new@example.com',
          is_primary: true,
          type: 'work',
        },
      ]);
      // Should have added email
      expect(call.addEmails).toEqual([
        { address: 'added@example.com', is_primary: false, type: 'personal' },
      ]);
      // Should have removed phone
      expect(call.removePhones).toEqual(['phone-1']);
    });

    it('should not send diff arrays when no originalData', async () => {
      mockWorkflowContactClient.updateContact.mockResolvedValue({
        success: true,
        data: { contact: { id: 'contact-123' } },
      });

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.updateContact(
          'contact-123',
          sampleContactData,
          sampleWorkflowOptions
          // no originalData
        );
      });

      const call = mockWorkflowContactClient.updateContact.mock.calls[0][0];
      expect(call.addEmails).toBeUndefined();
      expect(call.removeEmails).toBeUndefined();
      expect(call.updateEmails).toBeUndefined();
      expect(call.addPhones).toBeUndefined();
      expect(call.removePhones).toBeUndefined();
      expect(call.updatePhones).toBeUndefined();
    });

    it('should handle update failure', async () => {
      mockWorkflowContactClient.updateContact.mockResolvedValue({
        success: false,
        error: 'Failed to update contact',
      });

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.updateContact(
          'contact-123',
          sampleContactData,
          sampleWorkflowOptions
        );
      });

      expect(workflowResult).toEqual({
        success: false,
        error: 'Failed to update contact',
      });
    });
  });

  describe('handleConfirmationProceed', () => {
    it('should create contact with skipDuplicateCheck=true', async () => {
      const mockResult = {
        success: true,
        contactId: 'contact-123',
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.handleConfirmationProceed(
          sampleContactData,
          sampleWorkflowOptions
        );
      });

      // Must submit the TRANSFORMED backend shape, not the raw form data
      expect(mockMutate).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: sampleBackendData,
          workflowOptions: {
            ...sampleWorkflowOptions,
            skipDuplicateCheck: true,
          },
        },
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
          await result.current.handleConfirmationProceed(
            sampleContactData,
            sampleWorkflowOptions
          );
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
          { value: 'roger.federer@atp.com', isPrimary: true },
        ],
        phones: [],
        jobTitle: 'Tennis Player',
        companyName: 'ATP',
      };

      const mockResult = {
        success: true,
        contactId: 'contact-merged-123',
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.handleMergeComplete(
          mergedData,
          sampleWorkflowOptions
        );
      });

      // Merged data from StreamlinedMergeDialog is camelCase form data;
      // the hook must transform it to the backend shape before submit.
      expect(mockMutate).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: {
            first_name: 'Roger',
            last_name: 'Federer',
            job_title: 'Tennis Player',
            company: 'ATP',
            notes: '',
            linkedin_url: '',
            emails: [
              {
                address: 'roger.fedrer@example.com',
                is_primary: false,
                type: 'work',
                is_verified: false,
              },
              {
                address: 'roger.federer@atp.com',
                is_primary: true,
                type: 'work',
                is_verified: false,
              },
            ],
            phones: [],
          },
          workflowOptions: {
            ...sampleWorkflowOptions,
            skipDuplicateCheck: true,
          },
        },
      });
    });

    it('should handle merge complete failure', async () => {
      const mergedData: StreamlinedContactData = {
        firstName: 'Roger',
        lastName: 'Federer',
        emails: [],
      };

      const mockError = new Error('contacts.workflow.failedToCreateMerged');
      mockMutate.mockRejectedValue(mockError);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await expect(
        act(async () => {
          await result.current.handleMergeComplete(
            mergedData,
            sampleWorkflowOptions
          );
        })
      ).rejects.toThrow('contacts.workflow.failedToCreateMerged');

      expect(result.current.isSubmitting).toBe(false);
    });

    it('should handle null result from merge complete', async () => {
      const mergedData: StreamlinedContactData = {
        firstName: 'Test',
        lastName: 'User',
        emails: [],
      };

      mockMutate.mockResolvedValue(null);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await expect(
        act(async () => {
          await result.current.handleMergeComplete(
            mergedData,
            sampleWorkflowOptions
          );
        })
      ).rejects.toThrow('contacts.workflow.failedToCreateMerged');
    });
  });

  describe('handleMergeSkip', () => {
    // Regression: "Create Anyway" used to resubmit the RAW camelCase
    // formData; the backend Zod schema rejected it (emails need
    // `address`, not `value`) and the contact was never created.
    it('should create contact ignoring duplicates, submitting the transformed backend shape', async () => {
      const mockResult = {
        success: true,
        contactId: 'contact-skip-123',
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.handleMergeSkip(
          sampleContactData,
          sampleWorkflowOptions
        );
      });

      expect(mockMutate).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: sampleBackendData,
          workflowOptions: {
            ...sampleWorkflowOptions,
            skipDuplicateCheck: true,
          },
        },
      });
    });

    it('should handle merge skip failure', async () => {
      const mockError = new Error('contacts.workflow.failedToCreate');
      mockMutate.mockRejectedValue(mockError);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await expect(
        act(async () => {
          await result.current.handleMergeSkip(
            sampleContactData,
            sampleWorkflowOptions
          );
        })
      ).rejects.toThrow('contacts.workflow.failedToCreate');

      expect(result.current.isSubmitting).toBe(false);
    });
  });

  describe('handleCompanyConfirmation', () => {
    it('should create contact with new company', async () => {
      const mockResult = {
        success: true,
        contactId: 'contact-with-company-123',
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.handleCompanyConfirmation(
          sampleContactData,
          {
            action: 'create',
            companyName: 'New Company Inc',
          },
          sampleWorkflowOptions
        );
      });

      expect(mockMutate).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'companyConfirmation',
        data: {
          contactData: sampleBackendData,
          companyDecision: {
            action: 'create',
            companyName: 'New Company Inc',
          },
          workflowOptions: sampleWorkflowOptions,
        },
      });

      // Should reset workflow after success
      expect(result.current.showCompanyDialog).toBe(false);
      expect(result.current.companyExtractionData).toBe(null);
    });

    it('should create contact with selected existing company', async () => {
      const mockResult = {
        success: true,
        contactId: 'contact-with-existing-company',
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.handleCompanyConfirmation(
          sampleContactData,
          {
            action: 'select',
            companyId: 'existing-company-456',
            companyName: 'Existing Corp',
          },
          sampleWorkflowOptions
        );
      });

      expect(mockMutate).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'companyConfirmation',
        data: {
          contactData: sampleBackendData,
          companyDecision: {
            action: 'select',
            companyId: 'existing-company-456',
            companyName: 'Existing Corp',
          },
          workflowOptions: sampleWorkflowOptions,
        },
      });
    });

    it('should create contact skipping company association', async () => {
      const mockResult = {
        success: true,
        contactId: 'contact-no-company',
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.handleCompanyConfirmation(
          sampleContactData,
          { action: 'skip' },
          sampleWorkflowOptions
        );
      });

      expect(mockMutate).toHaveBeenCalledWith({
        entityType: 'contact',
        operation: 'companyConfirmation',
        data: {
          contactData: sampleBackendData,
          companyDecision: { action: 'skip' },
          workflowOptions: sampleWorkflowOptions,
        },
      });
    });

    it('should handle company confirmation failure', async () => {
      const mockError = new Error(
        'contacts.workflow.failedToCreateWithCompany'
      );
      mockMutate.mockRejectedValue(mockError);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await expect(
        act(async () => {
          await result.current.handleCompanyConfirmation(
            sampleContactData,
            { action: 'create', companyName: 'New Co' },
            sampleWorkflowOptions
          );
        })
      ).rejects.toThrow('contacts.workflow.failedToCreateWithCompany');

      expect(result.current.isSubmitting).toBe(false);
    });

    it('should handle null result from company confirmation', async () => {
      mockMutate.mockResolvedValue(null);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await expect(
        act(async () => {
          await result.current.handleCompanyConfirmation(
            sampleContactData,
            { action: 'create', companyName: 'Test' },
            sampleWorkflowOptions
          );
        })
      ).rejects.toThrow('contacts.workflow.failedToCreateWithCompany');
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
          companyCreated: { id: 'company-123', name: 'ATP' },
        },
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      await act(async () => {
        await result.current.createContact(sampleContactData, {
          ...sampleWorkflowOptions,
          backgroundMode: true,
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
          confidence: 90,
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

    it('should manage showCompanyDialog state', () => {
      const { result } = renderHook(() => useStreamlinedWorkflow());

      expect(result.current.showCompanyDialog).toBe(false);

      act(() => {
        result.current.setShowCompanyDialog(true);
      });

      expect(result.current.showCompanyDialog).toBe(true);

      act(() => {
        result.current.setShowCompanyDialog(false);
      });

      expect(result.current.showCompanyDialog).toBe(false);
    });

    it('should manage companyExtractionData state', () => {
      const { result } = renderHook(() => useStreamlinedWorkflow());

      expect(result.current.companyExtractionData).toBe(null);

      const extractionData = {
        extractedCompanies: [
          {
            name: 'Test Corp',
            confidence: 80,
            source: 'domain' as const,
            isExisting: false,
          },
        ],
      };

      act(() => {
        result.current.setCompanyExtractionData(extractionData);
      });

      expect(result.current.companyExtractionData).toEqual(extractionData);

      act(() => {
        result.current.setCompanyExtractionData(null);
      });

      expect(result.current.companyExtractionData).toBe(null);
    });

    it('should reset company dialog state when resetWorkflow is called', () => {
      const { result } = renderHook(() => useStreamlinedWorkflow());

      // Set company-related state
      act(() => {
        result.current.setShowCompanyDialog(true);
        result.current.setCompanyExtractionData({
          extractedCompanies: [
            {
              name: 'Company',
              confidence: 90,
              source: 'signature' as const,
              isExisting: true,
            },
          ],
        });
      });

      expect(result.current.showCompanyDialog).toBe(true);
      expect(result.current.companyExtractionData).not.toBe(null);

      // Reset workflow
      act(() => {
        result.current.resetWorkflow();
      });

      expect(result.current.showCompanyDialog).toBe(false);
      expect(result.current.companyExtractionData).toBe(null);
    });

    it('should properly toggle confirmation state', () => {
      const { result } = renderHook(() => useStreamlinedWorkflow());

      expect(result.current.showConfirmation).toBe(false);

      act(() => {
        result.current.setShowConfirmation(true);
      });

      expect(result.current.showConfirmation).toBe(true);

      act(() => {
        result.current.setShowConfirmation(false);
      });

      expect(result.current.showConfirmation).toBe(false);
    });

    it('should properly toggle merge dialog state', () => {
      const { result } = renderHook(() => useStreamlinedWorkflow());

      expect(result.current.showMergeDialog).toBe(false);

      act(() => {
        result.current.setShowMergeDialog(true);
      });

      expect(result.current.showMergeDialog).toBe(true);

      act(() => {
        result.current.setShowMergeDialog(false);
      });

      expect(result.current.showMergeDialog).toBe(false);
    });
  });

  describe('edge cases', () => {
    it('should handle empty contact data', async () => {
      const emptyData: StreamlinedContactData = {
        firstName: '',
        lastName: '',
      };

      // This should likely fail validation at the service level
      const mockError = new Error(
        'Validation failed: firstName and lastName are required'
      );
      mockMutate.mockRejectedValue(mockError);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(
          emptyData,
          sampleWorkflowOptions
        );
      });

      expect(workflowResult).toEqual({
        success: false,
        error: 'Validation failed: firstName and lastName are required',
      });
    });

    it('should handle special characters in names', async () => {
      const specialCharData: StreamlinedContactData = {
        firstName: 'José María',
        lastName: 'García-Sánchez',
        emails: [{ value: 'jose.garcia@empresa.es', isPrimary: true }],
      };

      const mockResult = {
        success: true,
        contactId: 'contact-special-123',
      };

      mockMutate.mockResolvedValue(mockResult);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(
          specialCharData,
          sampleWorkflowOptions
        );
      });

      expect(workflowResult).toEqual({
        success: true,
        contactId: 'contact-special-123',
      });
    });

    it('should handle network timeout errors', async () => {
      const timeoutError = new Error('Network request timed out');
      timeoutError.name = 'TimeoutError';
      mockMutate.mockRejectedValue(timeoutError);

      const { result } = renderHook(() => useStreamlinedWorkflow());

      let workflowResult;
      await act(async () => {
        workflowResult = await result.current.createContact(
          sampleContactData,
          sampleWorkflowOptions
        );
      });

      expect(workflowResult).toEqual({
        success: false,
        error: 'Network request timed out',
      });
    });
  });
});

// =============================================================================
// Diff Utility Tests (pure functions, no hooks)
// =============================================================================

describe('computeEmailDiff', () => {
  it('should detect added emails (no id)', () => {
    const original: EmailEntry[] = [];
    const current: EmailEntry[] = [
      { value: 'new@example.com', isPrimary: true, type: 'work' },
    ];
    const diff = computeEmailDiff(original, current);
    expect(diff.add).toEqual([
      { address: 'new@example.com', is_primary: true, type: 'work' },
    ]);
    expect(diff.remove).toEqual([]);
    expect(diff.update).toEqual([]);
  });

  it('should detect removed emails (id in original, not in current)', () => {
    const original: EmailEntry[] = [
      { id: 'e1', value: 'old@example.com', isPrimary: true, type: 'work' },
    ];
    const current: EmailEntry[] = [];
    const diff = computeEmailDiff(original, current);
    expect(diff.add).toEqual([]);
    expect(diff.remove).toEqual(['e1']);
    expect(diff.update).toEqual([]);
  });

  it('should detect updated emails (same id, different value)', () => {
    const original: EmailEntry[] = [
      { id: 'e1', value: 'old@example.com', isPrimary: true, type: 'work' },
    ];
    const current: EmailEntry[] = [
      { id: 'e1', value: 'changed@example.com', isPrimary: true, type: 'work' },
    ];
    const diff = computeEmailDiff(original, current);
    expect(diff.add).toEqual([]);
    expect(diff.remove).toEqual([]);
    expect(diff.update).toEqual([
      {
        id: 'e1',
        address: 'changed@example.com',
        is_primary: true,
        type: 'work',
      },
    ]);
  });

  it('should detect updated emails when isPrimary changes', () => {
    const original: EmailEntry[] = [
      { id: 'e1', value: 'same@example.com', isPrimary: false, type: 'work' },
    ];
    const current: EmailEntry[] = [
      { id: 'e1', value: 'same@example.com', isPrimary: true, type: 'work' },
    ];
    const diff = computeEmailDiff(original, current);
    expect(diff.update).toHaveLength(1);
    expect(diff.update[0].is_primary).toBe(true);
  });

  it('should not include unchanged emails in update', () => {
    const original: EmailEntry[] = [
      { id: 'e1', value: 'same@example.com', isPrimary: true, type: 'work' },
    ];
    const current: EmailEntry[] = [
      { id: 'e1', value: 'same@example.com', isPrimary: true, type: 'work' },
    ];
    const diff = computeEmailDiff(original, current);
    expect(diff.add).toEqual([]);
    expect(diff.remove).toEqual([]);
    expect(diff.update).toEqual([]);
  });

  it('should skip empty value entries in add', () => {
    const original: EmailEntry[] = [];
    const current: EmailEntry[] = [{ value: '', isPrimary: false }];
    const diff = computeEmailDiff(original, current);
    expect(diff.add).toEqual([]);
  });

  it('should handle complex mixed scenario', () => {
    const original: EmailEntry[] = [
      { id: 'e1', value: 'keep@example.com', isPrimary: true, type: 'work' },
      {
        id: 'e2',
        value: 'remove@example.com',
        isPrimary: false,
        type: 'personal',
      },
      { id: 'e3', value: 'update@example.com', isPrimary: false, type: 'work' },
    ];
    const current: EmailEntry[] = [
      { id: 'e1', value: 'keep@example.com', isPrimary: true, type: 'work' }, // unchanged
      {
        id: 'e3',
        value: 'updated@example.com',
        isPrimary: true,
        type: 'personal',
      }, // updated
      { value: 'brand-new@example.com', isPrimary: false, type: 'work' }, // added
    ];
    const diff = computeEmailDiff(original, current);
    expect(diff.add).toEqual([
      { address: 'brand-new@example.com', is_primary: false, type: 'work' },
    ]);
    expect(diff.remove).toEqual(['e2']);
    expect(diff.update).toEqual([
      {
        id: 'e3',
        address: 'updated@example.com',
        is_primary: true,
        type: 'personal',
      },
    ]);
  });
});

describe('computePhoneDiff', () => {
  it('should detect added phones', () => {
    const original: PhoneEntry[] = [];
    const current: PhoneEntry[] = [
      { value: '+1234567890', isPrimary: true, type: 'mobile' },
    ];
    const diff = computePhoneDiff(original, current);
    // computePhoneDiff stamps country_code from detectCountry / the
    // app's default region — exact value depends on the test runner's
    // locale, so we assert the rest of the shape and the country_code
    // is at least a string (possibly empty).
    expect(diff.add).toHaveLength(1);
    expect(diff.add[0]).toMatchObject({
      number: '+1234567890',
      is_primary: true,
      type: 'mobile',
    });
    expect(typeof diff.add[0].country_code).toBe('string');
    expect(diff.remove).toEqual([]);
    expect(diff.update).toEqual([]);
  });

  it('should detect removed phones', () => {
    const original: PhoneEntry[] = [
      { id: 'p1', value: '+1234567890', isPrimary: true, type: 'mobile' },
    ];
    const current: PhoneEntry[] = [];
    const diff = computePhoneDiff(original, current);
    expect(diff.remove).toEqual(['p1']);
  });

  it('should detect updated phones', () => {
    const original: PhoneEntry[] = [
      { id: 'p1', value: '+1234567890', isPrimary: true, type: 'mobile' },
    ];
    const current: PhoneEntry[] = [
      { id: 'p1', value: '+0987654321', isPrimary: true, type: 'mobile' },
    ];
    const diff = computePhoneDiff(original, current);
    expect(diff.update).toEqual([
      { id: 'p1', number: '+0987654321', is_primary: true, type: 'mobile' },
    ]);
  });

  it('should handle countryCode for added phones', () => {
    const original: PhoneEntry[] = [];
    const current: PhoneEntry[] = [
      {
        value: '+41791234567',
        isPrimary: true,
        type: 'mobile',
        countryCode: '+41',
      },
    ];
    const diff = computePhoneDiff(original, current);
    expect(diff.add[0].country_code).toBe('+41');
  });

  it('should skip empty value entries in add', () => {
    const original: PhoneEntry[] = [];
    const current: PhoneEntry[] = [{ value: '', isPrimary: false }];
    const diff = computePhoneDiff(original, current);
    expect(diff.add).toEqual([]);
  });
});

describe('toBackendStreamlinedData', () => {
  it('should map camelCase fields and email/phone entries to the backend shape', () => {
    const formData: StreamlinedContactData = {
      firstName: 'Ada',
      lastName: 'Lovelace',
      jobTitle: 'Mathematician',
      companyName: 'Analytical Engines',
      notes: 'first programmer',
      linkedinUrl: 'https://linkedin.com/in/ada',
      emails: [{ value: 'ada@example.com', isPrimary: true, type: 'personal' }],
      phones: [{ value: '+41791234567', isPrimary: true, type: 'work' }],
    };

    expect(toBackendStreamlinedData(formData)).toEqual({
      first_name: 'Ada',
      last_name: 'Lovelace',
      job_title: 'Mathematician',
      company: 'Analytical Engines',
      notes: 'first programmer',
      linkedin_url: 'https://linkedin.com/in/ada',
      emails: [
        {
          address: 'ada@example.com',
          is_primary: true,
          type: 'personal',
          is_verified: false,
        },
      ],
      phones: [
        {
          number: '+41791234567',
          is_primary: true,
          type: 'work',
          country_code: '',
        },
      ],
    });
  });

  it('should filter out empty email and phone rows', () => {
    const formData: StreamlinedContactData = {
      firstName: 'Ada',
      lastName: 'Lovelace',
      emails: [
        { value: '', isPrimary: false },
        { value: 'kept@example.com', isPrimary: false },
      ],
      phones: [{ value: '', isPrimary: false }],
    };

    const result = toBackendStreamlinedData(formData);
    expect(result.emails).toEqual([
      {
        address: 'kept@example.com',
        is_primary: false,
        type: 'work',
        is_verified: false,
      },
    ]);
    expect(result.phones).toEqual([]);
  });

  it('should apply defaults for missing optional fields and entry types', () => {
    const formData = {
      firstName: 'Ada',
      lastName: 'Lovelace',
      emails: [{ value: 'ada@example.com', isPrimary: false }],
      phones: [{ value: '+123', isPrimary: false }],
    } as StreamlinedContactData;

    expect(toBackendStreamlinedData(formData)).toEqual({
      first_name: 'Ada',
      last_name: 'Lovelace',
      job_title: '',
      company: '',
      notes: '',
      linkedin_url: '',
      emails: [
        {
          address: 'ada@example.com',
          is_primary: false,
          type: 'work',
          is_verified: false,
        },
      ],
      phones: [
        {
          number: '+123',
          is_primary: false,
          type: 'mobile',
          country_code: '',
        },
      ],
    });
  });

  it('should tolerate absent emails/phones arrays', () => {
    const formData = {
      firstName: 'Ada',
      lastName: 'Lovelace',
    } as StreamlinedContactData;

    const result = toBackendStreamlinedData(formData);
    expect(result.emails).toEqual([]);
    expect(result.phones).toEqual([]);
  });
});
