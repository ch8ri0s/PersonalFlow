import { useState, useCallback } from 'react';
import { logger } from '../utils/logger';
import { useUnifiedMutation } from './useUnifiedData';
import type { StreamlinedContactData, WorkflowOptions } from '../components/contact/StreamlinedContactModal';
import type { DuplicateContact } from '../components/contact/StreamlinedMergeDialog';
import type { ConfirmationData } from '../components/contact/StreamlinedConfirmationDialog';

export interface WorkflowResult {
  success: boolean;
  contactId?: string;
  requiresConfirmation?: boolean;
  confirmationData?: ConfirmationData;
  error?: string;
}

export interface UseStreamlinedWorkflowReturn {
  // State
  isSubmitting: boolean;
  showConfirmation: boolean;
  showMergeDialog: boolean;
  confirmationData: ConfirmationData | null;
  selectedDuplicate: DuplicateContact | null;
  confirmationTimer: number | null;
  
  // Actions
  createContact: (formData: StreamlinedContactData, workflowOptions: WorkflowOptions) => Promise<WorkflowResult>;
  updateContact: (contactId: string, formData: StreamlinedContactData, workflowOptions: WorkflowOptions) => Promise<WorkflowResult>;
  handleConfirmationProceed: (formData: StreamlinedContactData, workflowOptions: WorkflowOptions) => Promise<void>;
  handleMergeComplete: (mergedData: StreamlinedContactData, workflowOptions: WorkflowOptions) => Promise<void>;
  handleMergeSkip: (formData: StreamlinedContactData, workflowOptions: WorkflowOptions) => Promise<void>;
  
  // State management
  setShowConfirmation: (show: boolean) => void;
  setShowMergeDialog: (show: boolean) => void;
  setSelectedDuplicate: (duplicate: DuplicateContact | null) => void;
  startConfirmationTimer: () => void;
  stopConfirmationTimer: () => void;
  
  // Cleanup
  resetWorkflow: () => void;
}

export const useStreamlinedWorkflow = (): UseStreamlinedWorkflowReturn => {
  // State
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [showMergeDialog, setShowMergeDialog] = useState(false);
  const [confirmationData, setConfirmationData] = useState<ConfirmationData | null>(null);
  const [selectedDuplicate, setSelectedDuplicate] = useState<DuplicateContact | null>(null);
  const [confirmationTimer, setConfirmationTimer] = useState<number | null>(null);
  const [timerRef, setTimerRef] = useState<number | null>(null);

  const { mutate: createContactMutation } = useUnifiedMutation();
  const { mutate: updateContactMutation } = useUnifiedMutation();

  // Create contact through streamlined workflow
  const createContact = useCallback(async (
    formData: StreamlinedContactData, 
    workflowOptions: WorkflowOptions
  ): Promise<WorkflowResult> => {
    setIsSubmitting(true);
    
    try {
      logger.info('useStreamlinedWorkflow: Creating contact', { 
        name: `${formData.firstName} ${formData.lastName}`,
        options: workflowOptions 
      });

      const result = await createContactMutation({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: formData,
          workflowOptions: workflowOptions
        }
      });

      if (result) {
        // Check if confirmation is required
        if (result.requiresConfirmation && result.confirmationData) {
          setConfirmationData(result.confirmationData);
          
          // If duplicates found, show merge dialog instead of simple confirmation
          if (result.confirmationData.duplicates?.length) {
            const bestDuplicate = result.confirmationData.duplicates.reduce((best: any, current: any) => 
              current.confidence > best.confidence ? current : best
            );
            setSelectedDuplicate(bestDuplicate);
            setShowMergeDialog(true);
          } else {
            setShowConfirmation(true);
            
            // Start confirmation timer if in background mode
            if (workflowOptions.backgroundMode && workflowOptions.showConfirmation) {
              startConfirmationTimer();
            }
          }
        }
        
        return {
          success: true,
          contactId: result.contactId,
          requiresConfirmation: result.requiresConfirmation,
          confirmationData: result.confirmationData
        };
      } else {
        throw new Error('Failed to create contact');
      }

    } catch (error: any) {
      logger.error('useStreamlinedWorkflow: Contact creation failed', { error });
      return {
        success: false,
        error: error.message || 'Failed to create contact'
      };
    } finally {
      setIsSubmitting(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createContactMutation]);

  // Update contact through streamlined workflow
  const updateContact = useCallback(async (
    contactId: string,
    formData: StreamlinedContactData, 
    workflowOptions: WorkflowOptions
  ): Promise<WorkflowResult> => {
    setIsSubmitting(true);
    
    try {
      logger.info('useStreamlinedWorkflow: Updating contact', { 
        contactId,
        name: `${formData.firstName} ${formData.lastName}`,
        options: workflowOptions 
      });

      const result = await updateContactMutation({
        entityType: 'contact',
        operation: 'update',
        id: contactId,
        data: {
          streamlinedData: formData,
          workflowOptions: workflowOptions
        }
      });

      if (result) {
        return {
          success: true,
          contactId: contactId
        };
      } else {
        throw new Error('Failed to update contact');
      }

    } catch (error: any) {
      logger.error('useStreamlinedWorkflow: Contact update failed', { error });
      return {
        success: false,
        error: error.message || 'Failed to update contact'
      };
    } finally {
      setIsSubmitting(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [updateContactMutation]);

  // Handle confirmation proceed (create anyway, ignoring duplicates)
  const handleConfirmationProceed = useCallback(async (
    formData: StreamlinedContactData, 
    workflowOptions: WorkflowOptions
  ) => {
    setIsSubmitting(true);
    
    try {
      stopConfirmationTimer();
      
      const result = await createContactMutation({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: formData,
          workflowOptions: {
            ...workflowOptions,
            skipDuplicateCheck: true // Skip duplicate check this time
          }
        }
      });

      if (result) {
        logger.info('useStreamlinedWorkflow: Contact created after confirmation', { 
          contactId: result.contactId 
        });
        resetWorkflow();
        return result;
      } else {
        throw new Error('Failed to create contact after confirmation');
      }

    } catch (error: any) {
      logger.error('useStreamlinedWorkflow: Contact creation failed after confirmation', { error });
      throw error;
    } finally {
      setIsSubmitting(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createContactMutation]);

  // Handle merge completion (create with merged data)
  const handleMergeComplete = useCallback(async (
    mergedData: StreamlinedContactData, 
    workflowOptions: WorkflowOptions
  ) => {
    setIsSubmitting(true);
    
    try {
      logger.info('useStreamlinedWorkflow: Creating contact with merged data', { 
        mergedContact: `${mergedData.firstName} ${mergedData.lastName}`
      });

      const result = await createContactMutation({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: mergedData,
          workflowOptions: {
            ...workflowOptions,
            skipDuplicateCheck: true // Skip since we already handled duplicates
          }
        }
      });

      if (result) {
        logger.info('useStreamlinedWorkflow: Merged contact created successfully', { 
          contactId: result.contactId 
        });
        resetWorkflow();
        return result;
      } else {
        throw new Error('Failed to create merged contact');
      }

    } catch (error: any) {
      logger.error('useStreamlinedWorkflow: Merged contact creation failed', { error });
      throw error;
    } finally {
      setIsSubmitting(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createContactMutation]);

  // Handle merge skip (create new anyway)
  const handleMergeSkip = useCallback(async (
    formData: StreamlinedContactData, 
    workflowOptions: WorkflowOptions
  ) => {
    setIsSubmitting(true);
    
    try {
      const result = await createContactMutation({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: formData,
          workflowOptions: {
            ...workflowOptions,
            skipDuplicateCheck: true
          }
        }
      });

      if (result) {
        logger.info('useStreamlinedWorkflow: Contact created, skipping duplicates', { 
          contactId: result.contactId 
        });
        resetWorkflow();
        return result;
      } else {
        throw new Error('Failed to create contact');
      }

    } catch (error: any) {
      logger.error('useStreamlinedWorkflow: Contact creation failed after skipping duplicates', { error });
      throw error;
    } finally {
      setIsSubmitting(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createContactMutation]);

  // Timer management
  const startConfirmationTimer = useCallback(() => {
    stopConfirmationTimer(); // Clear any existing timer
    setConfirmationTimer(5);
    
    const interval = window.setInterval(() => {
      setConfirmationTimer(prev => {
        if (prev === null || prev <= 1) {
          window.clearInterval(interval);
          setTimerRef(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    
    setTimerRef(interval);
  }, []);

  const stopConfirmationTimer = useCallback(() => {
    if (timerRef) {
      window.clearInterval(timerRef);
      setTimerRef(null);
    }
    setConfirmationTimer(null);
  }, [timerRef]);

  // Reset all workflow state
  const resetWorkflow = useCallback(() => {
    setShowConfirmation(false);
    setShowMergeDialog(false);
    setConfirmationData(null);
    setSelectedDuplicate(null);
    stopConfirmationTimer();
     
  }, [stopConfirmationTimer]);

  return {
    // State
    isSubmitting,
    showConfirmation,
    showMergeDialog,
    confirmationData,
    selectedDuplicate,
    confirmationTimer,
    
    // Actions
    createContact,
    updateContact,
    handleConfirmationProceed,
    handleMergeComplete,
    handleMergeSkip,
    
    // State management
    setShowConfirmation,
    setShowMergeDialog,
    setSelectedDuplicate,
    startConfirmationTimer,
    stopConfirmationTimer,
    
    // Cleanup
    resetWorkflow,
  };
};