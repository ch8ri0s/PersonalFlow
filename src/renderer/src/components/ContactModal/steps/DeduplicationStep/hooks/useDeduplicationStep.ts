/**
 * Custom hook for DeduplicationStep state management and logic
 * Encapsulates all state, side effects, and business logic
 */
import { useState, useEffect, useCallback } from 'react';
import { logger } from '../../../../../utils/logger';
import {
  ContactData,
  DuplicateCheckResult,
  MergeSelections,
  CheckState,
  DeduplicationStepResult,
  MergedContactData,
} from '../types';

/**
 * Extract company name from the company field which can be either a string or an object
 */
const getCompanyName = (
  company: string | { name: string } | undefined
): string | undefined => {
  if (!company) return undefined;
  if (typeof company === 'string') return company;
  if (typeof company === 'object' && 'name' in company) return company.name;
  return undefined;
};

interface UseDeduplicationStepProps {
  contactData: ContactData;
  onNext: (data?: DeduplicationStepResult) => void;
  onChange?: (data: { duplicateCheckResult: DuplicateCheckResult }) => void;
}

interface UseDeduplicationStepReturn {
  // State
  checkState: CheckState;
  result: DuplicateCheckResult | null;
  error: string | null;
  progress: number;
  showMergeDetails: boolean;
  showAdvancedSettings: boolean;
  showPromptEditor: boolean;
  customPrompt: string;
  isLoadingPrompt: boolean;
  mergeSelections: MergeSelections;

  // Actions
  handleAction: (action: 'merge' | 'create_new') => void;
  handleMergeComplete: () => void;
  handleMergeSelectionChange: (
    field: keyof MergeSelections,
    value: 'existing' | 'new'
  ) => void;
  handleRetry: () => void;
  handleSkip: () => void;
  toggleAdvancedSettings: () => void;
  togglePromptEditor: () => void;
  setCustomPrompt: (prompt: string) => void;
  updatePrompt: () => Promise<void>;
  loadCurrentPrompt: () => Promise<void>;
  cancelMerge: () => void;

  // Helpers
  getConfidenceColor: (confidence: number) => string;
  getConfidenceLabel: (confidence: number) => string;
}

const DEFAULT_MERGE_SELECTIONS: MergeSelections = {
  firstName: 'existing',
  lastName: 'existing',
  phone: 'existing',
  company: 'new',
  jobTitle: 'new',
};

export function useDeduplicationStep({
  contactData,
  onNext,
  onChange,
}: UseDeduplicationStepProps): UseDeduplicationStepReturn {
  // Core state
  const [checkState, setCheckState] = useState<CheckState>(CheckState.CHECKING);
  const [result, setResult] = useState<DuplicateCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);

  // UI state
  const [showMergeDetails, setShowMergeDetails] = useState(false);
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const [showPromptEditor, setShowPromptEditor] = useState(false);
  const [customPrompt, setCustomPrompt] = useState('');
  const [isLoadingPrompt, setIsLoadingPrompt] = useState(false);

  // Merge selections state
  const [mergeSelections, setMergeSelections] = useState<MergeSelections>(
    DEFAULT_MERGE_SELECTIONS
  );

  // Load prompt on mount
  const loadCurrentPrompt = useCallback(async () => {
    try {
      setIsLoadingPrompt(true);
      const response = await window.kg.invoke('contact:getDeduplicationConfig');
      if (response.success && response.data?.prompt) {
        setCustomPrompt(response.data.prompt);
      }
    } catch (err) {
      logger.warn('DeduplicationStep: Failed to load current prompt', {
        error: err,
      });
    } finally {
      setIsLoadingPrompt(false);
    }
  }, []);

  // Check for duplicates
  const checkForDuplicates = useCallback(async () => {
    try {
      setCheckState(CheckState.CHECKING);
      setError(null);
      setProgress(0);

      // Simulate progress
      const progressInterval = setInterval(() => {
        setProgress((prev) => Math.min(prev + 10, 90));
      }, 100);

      logger.debug('DeduplicationStep: Checking for duplicates', {
        contactData,
      });

      // Format contact data for deduplication service
      const formattedData = {
        firstName: contactData.firstName || '',
        lastName: contactData.lastName || '',
        emails:
          contactData.emails?.map((e) => ({
            value: e.value,
            isPrimary: e.isPrimary,
          })) || [],
        phones:
          contactData.phones?.map((p) => ({
            value: p.value,
            isPrimary: p.isPrimary,
          })) || [],
        jobTitle: contactData.jobTitle || '',
        company: contactData.company || '',
      };

      const response = await window.kg.invoke(
        'contact:checkDuplicates',
        formattedData
      );

      clearInterval(progressInterval);
      setProgress(100);

      if (response.success) {
        const duplicateResult = response.data;
        setResult(duplicateResult);

        if (duplicateResult.hasDuplicates) {
          setCheckState(CheckState.DUPLICATES_FOUND);
        } else {
          setCheckState(CheckState.NO_DUPLICATES);
        }

        // Notify parent of deduplication result for later use
        onChange?.({ duplicateCheckResult: duplicateResult });
      } else {
        throw new Error(response.error || 'Failed to check for duplicates');
      }
    } catch (err: unknown) {
      const errorObj = err as { message?: string; error?: string };
      const errorMessage =
        errorObj?.message || errorObj?.error || 'Unknown error occurred';
      logger.error('DeduplicationStep: Error checking duplicates', {
        error: errorMessage,
        errorType: typeof err,
        errorDetails: err,
      });
      setError(errorMessage);
      setCheckState(CheckState.ERROR);
    }
  }, [contactData, onChange]);

  // Load prompt on mount
  useEffect(() => {
    loadCurrentPrompt();
  }, [loadCurrentPrompt]);

  // Run duplicate check when contact data is available
  useEffect(() => {
    if (
      !result &&
      contactData.firstName &&
      contactData.lastName &&
      checkState === CheckState.CHECKING
    ) {
      checkForDuplicates();
    }
  }, [
    contactData.firstName,
    contactData.lastName,
    result,
    checkState,
    checkForDuplicates,
  ]);

  // Handle action (merge or create new)
  const handleAction = useCallback(
    (action: 'merge' | 'create_new') => {
      if (action === 'merge') {
        setShowMergeDetails(true);
      } else {
        onNext({
          action: 'create_new',
          skipDuplicateCheck: true,
          duplicateCheckResult: result ?? undefined,
        });
      }
    },
    [onNext, result]
  );

  // Handle merge completion
  const handleMergeComplete = useCallback(() => {
    if (!result?.possibleDuplicates[0]) {
      logger.error('DeduplicationStep: No duplicate contact to merge with');
      return;
    }

    const existingContact = result.possibleDuplicates[0];

    // Build merged data based on selections
    const mergedData: MergedContactData = {
      firstName:
        mergeSelections.firstName === 'existing'
          ? existingContact.firstName
          : contactData.firstName,
      lastName:
        mergeSelections.lastName === 'existing'
          ? existingContact.lastName
          : contactData.lastName,
      phone:
        mergeSelections.phone === 'existing'
          ? existingContact.phone
          : contactData.phone,
      company:
        mergeSelections.company === 'existing'
          ? existingContact.company
          : getCompanyName(contactData.company),
      companyName:
        mergeSelections.company === 'existing'
          ? existingContact.companyName
          : contactData.companyName,
      jobTitle:
        mergeSelections.jobTitle === 'existing'
          ? existingContact.jobTitle
          : contactData.jobTitle,
      // Preserve emails from both sources
      emails: [
        ...(existingContact.emails || []),
        ...(contactData.emails || []),
      ].filter(
        (
          email: { value?: string } | undefined,
          index: number,
          self: Array<{ value?: string } | undefined>
        ) =>
          email?.value &&
          index === self.findIndex((e) => e?.value === email?.value)
      ) as Array<{ value: string; isPrimary?: boolean }>,
      // Preserve phones from both sources
      phones: [
        ...(existingContact.phones || []),
        ...(contactData.phones || []),
      ].filter(
        (
          phone: { value?: string } | undefined,
          index: number,
          self: Array<{ value?: string } | undefined>
        ) =>
          phone?.value &&
          index === self.findIndex((p) => p?.value === phone?.value)
      ) as Array<{ value: string; isPrimary?: boolean }>,
    };

    logger.debug('DeduplicationStep: Merge completed', {
      existingContactId: existingContact.id,
      mergedData,
    });

    onNext({
      action: 'update',
      contactId: existingContact.id,
      mergedData,
      mergeSelections,
      skipRemainingSteps: true,
      duplicateCheckResult: result,
    });
  }, [result, mergeSelections, contactData, onNext]);

  // Handle merge selection change
  const handleMergeSelectionChange = useCallback(
    (field: keyof MergeSelections, value: 'existing' | 'new') => {
      setMergeSelections((prev) => ({
        ...prev,
        [field]: value,
      }));
    },
    []
  );

  // Handle retry
  const handleRetry = useCallback(() => {
    setResult(null);
    checkForDuplicates();
  }, [checkForDuplicates]);

  // Handle skip
  const handleSkip = useCallback(() => {
    onNext({ skipDuplicateCheck: true });
  }, [onNext]);

  // Toggle advanced settings
  const toggleAdvancedSettings = useCallback(() => {
    setShowAdvancedSettings((prev) => !prev);
  }, []);

  // Toggle prompt editor
  const togglePromptEditor = useCallback(() => {
    setShowPromptEditor((prev) => !prev);
  }, []);

  // Update prompt
  const updatePrompt = useCallback(async () => {
    try {
      setIsLoadingPrompt(true);
      await window.kg.invoke('contact:updateDeduplicationPrompt', customPrompt);
      logger.info('DeduplicationStep: Prompt updated successfully');

      // Re-run deduplication with new prompt
      setResult(null);
      await checkForDuplicates();
    } catch (err) {
      logger.error('DeduplicationStep: Failed to update prompt', {
        error: err,
      });
      setError('Failed to update deduplication prompt');
    } finally {
      setIsLoadingPrompt(false);
    }
  }, [customPrompt, checkForDuplicates]);

  // Cancel merge
  const cancelMerge = useCallback(() => {
    setShowMergeDetails(false);
  }, []);

  // Get confidence color
  const getConfidenceColor = useCallback((confidence: number): string => {
    if (confidence >= 90) return 'text-green-700 bg-green-50 border-green-200';
    if (confidence >= 70) return 'text-blue-700 bg-blue-50 border-blue-200';
    if (confidence >= 50) return 'text-amber-700 bg-amber-50 border-amber-200';
    return 'text-red-700 bg-red-50 border-red-200';
  }, []);

  // Get confidence label
  const getConfidenceLabel = useCallback((confidence: number): string => {
    if (confidence >= 90) return 'Very High';
    if (confidence >= 70) return 'High';
    if (confidence >= 50) return 'Medium';
    return 'Low';
  }, []);

  return {
    // State
    checkState,
    result,
    error,
    progress,
    showMergeDetails,
    showAdvancedSettings,
    showPromptEditor,
    customPrompt,
    isLoadingPrompt,
    mergeSelections,

    // Actions
    handleAction,
    handleMergeComplete,
    handleMergeSelectionChange,
    handleRetry,
    handleSkip,
    toggleAdvancedSettings,
    togglePromptEditor,
    setCustomPrompt,
    updatePrompt,
    loadCurrentPrompt,
    cancelMerge,

    // Helpers
    getConfidenceColor,
    getConfidenceLabel,
  };
}
