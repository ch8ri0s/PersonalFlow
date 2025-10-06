/* eslint-disable max-lines-per-function, complexity, max-lines, react/jsx-max-depth */
import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Loader2,
  CheckCircle,
  AlertTriangle,
  Users,
  Settings,
  Edit3,
} from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardContent,
  Badge,
  Progress,
  Label,
  Textarea,
} from '../../ui';
import { logger } from '../../../utils/logger';
import { sanitizeText } from '../../../utils/sanitizer';

export interface DeduplicationStepProps {
  contactData: any;
  onNext: (data?: any) => void;
  onBack?: () => void;
  hideButtons?: boolean;
  onChange?: (data: any) => void;
}

interface DuplicateCheckResult {
  hasDuplicates: boolean;
  confidence: number;
  possibleDuplicates: any[];
  reasoning?: string;
  analysisDetails?: {
    emailMatches: number;
    nameMatches: number;
    phoneMatches: number;
    overallScore: number;
  };
}

enum CheckState {
  CHECKING = 'checking',
  NO_DUPLICATES = 'no_duplicates',
  DUPLICATES_FOUND = 'duplicates_found',
  ERROR = 'error',
}

export const DeduplicationStep: React.FC<DeduplicationStepProps> = ({
  contactData,
  onNext,
  onBack: _onBack,
  hideButtons: _hideButtons = false,
  onChange,
}) => {
  const [checkState, setCheckState] = useState<CheckState>(CheckState.CHECKING);
  const [result, setResult] = useState<DuplicateCheckResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [_selectedAction, setSelectedAction] = useState<
    'merge' | 'create_new' | null
  >(null);
  const [showMergeDetails, setShowMergeDetails] = useState(false);
  const [progress, setProgress] = useState(0);
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const [customPrompt, setCustomPrompt] = useState('');
  const [isLoadingPrompt, setIsLoadingPrompt] = useState(false);
  const [_hasCustomPrompt, setHasCustomPrompt] = useState(false);
  const [showPromptEditor, setShowPromptEditor] = useState(false);

  // State for merge field selections
  const [mergeSelections, setMergeSelections] = useState<{
    firstName: 'existing' | 'new';
    lastName: 'existing' | 'new';
    phone: 'existing' | 'new';
    company: 'existing' | 'new';
    jobTitle: 'existing' | 'new';
  }>({
    firstName: 'existing',
    lastName: 'existing',
    phone: 'existing',
    company: 'new',
    jobTitle: 'new',
  });

  // Load prompt on mount
  useEffect(() => {
    loadCurrentPrompt();
  }, []);

  // Only run duplicate check when we don't have a result yet AND we have contact data
  useEffect(() => {
    if (
      !result &&
      contactData.firstName &&
      contactData.lastName &&
      checkState === CheckState.CHECKING
    ) {
      checkForDuplicates();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contactData.firstName, contactData.lastName, result, checkState]);

  const loadCurrentPrompt = async () => {
    try {
      setIsLoadingPrompt(true);
      const response = await window.kg.invoke('contact:getDeduplicationConfig');
      if (response.success && response.data?.prompt) {
        setCustomPrompt(response.data.prompt);
        setHasCustomPrompt(true);
      }
    } catch (error) {
      logger.warn('DeduplicationStep: Failed to load current prompt', {
        error,
      });
    } finally {
      setIsLoadingPrompt(false);
    }
  };

  const checkForDuplicates = async () => {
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
          contactData.emails?.map((e: any) => ({
            value: e.value,
            isPrimary: e.isPrimary,
          })) || [],
        phones:
          contactData.phones?.map((p: any) => ({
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
    } catch (err: any) {
      const errorMessage =
        err?.message || err?.error || 'Unknown error occurred';
      logger.error('DeduplicationStep: Error checking duplicates', {
        error: errorMessage,
        errorType: typeof err,
        errorDetails: err,
      });
      setError(errorMessage);
      setCheckState(CheckState.ERROR);
    }
  };

  const handleAction = (action: 'merge' | 'create_new') => {
    setSelectedAction(action);

    if (action === 'merge') {
      setShowMergeDetails(true);
    } else {
      // Create as new contact
      onNext({
        action: 'create_new',
        skipDuplicateCheck: true,
        duplicateCheckResult: result,
      });
    }
  };

  const handleMergeSelectionChange = (
    field: keyof typeof mergeSelections,
    value: 'existing' | 'new'
  ) => {
    setMergeSelections((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const _handleMergeComplete = () => {
    const existingContact = result?.possibleDuplicates[0];

    // Build the merged contact data based on user selections
    const mergedData = {
      firstName:
        mergeSelections.firstName === 'existing'
          ? existingContact?.firstName
          : contactData.firstName,
      lastName:
        mergeSelections.lastName === 'existing'
          ? existingContact?.lastName
          : contactData.lastName,
      phone:
        mergeSelections.phone === 'existing'
          ? existingContact?.phone
          : contactData.phones?.[0]?.value,
      company:
        mergeSelections.company === 'existing'
          ? existingContact?.company
          : contactData.company,
      jobTitle:
        mergeSelections.jobTitle === 'existing'
          ? existingContact?.jobTitle
          : contactData.jobTitle,
    };

    onNext({
      action: 'update', // Changed from 'merged' to 'update'
      contactId: existingContact?.id,
      mergedData,
      mergeSelections,
      skipRemainingSteps: true, // Skip all remaining steps when updating
    });
  };

  const handleRetry = () => {
    checkForDuplicates();
  };

  const handleSkip = () => {
    onNext({ skipDuplicateCheck: true });
  };

  const updatePrompt = async () => {
    try {
      setIsLoadingPrompt(true);
      await window.kg.invoke('contact:updateDeduplicationPrompt', customPrompt);
      setHasCustomPrompt(true);
      logger.info('DeduplicationStep: Prompt updated successfully');

      // Re-run deduplication with new prompt
      checkForDuplicates();
    } catch (error) {
      logger.error('DeduplicationStep: Failed to update prompt', { error });
      setError('Failed to update deduplication prompt');
    } finally {
      setIsLoadingPrompt(false);
    }
  };

  const getConfidenceColor = (confidence: number) => {
    // High confidence = green (we're very certain)
    // Low confidence = red (we're uncertain)
    if (confidence >= 90) return 'text-green-700 bg-green-50 border-green-200';
    if (confidence >= 70) return 'text-blue-700 bg-blue-50 border-blue-200';
    if (confidence >= 50) return 'text-amber-700 bg-amber-50 border-amber-200';
    return 'text-red-700 bg-red-50 border-red-200';
  };

  const getConfidenceLabel = (confidence: number) => {
    if (confidence >= 90) return 'Very High';
    if (confidence >= 70) return 'High';
    if (confidence >= 50) return 'Medium';
    return 'Low';
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="space-y-6"
    >
      <AnimatePresence mode="wait">
        {/* Checking State */}
        {checkState === CheckState.CHECKING && (
          <motion.div
            key="checking"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <Card>
              <CardContent className="py-8">
                <div className="text-center space-y-4">
                  <div data-testid="duplicate-check-spinner">
                    <Loader2 className="w-12 h-12 mx-auto animate-spin text-blue-500" />
                  </div>
                  <h3 className="text-lg font-semibold">
                    Checking for duplicates...
                  </h3>
                  <p className="text-gray-600">
                    Searching existing contacts to prevent duplicates
                  </p>
                  <div className="max-w-xs mx-auto">
                    <Progress
                      value={progress}
                      className="h-2"
                      role="progressbar"
                      aria-label="Duplicate check progress"
                      aria-valuenow={progress}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    />
                  </div>
                  <div
                    aria-live="polite"
                    aria-atomic="true"
                    className="sr-only"
                  >
                    Checking for duplicates, {progress}% complete
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* No Duplicates Found */}
        {checkState === CheckState.NO_DUPLICATES && (
          <motion.div
            key="no-duplicates"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            data-testid="no-duplicates-success"
          >
            <Card className="border-green-200 bg-green-50">
              <CardContent className="py-8">
                <div className="text-center space-y-4">
                  <CheckCircle className="w-16 h-16 mx-auto text-green-500" />
                  <h3 className="text-lg font-semibold text-green-800">
                    ✓ No duplicates found
                  </h3>
                  <p className="text-green-700">Contact is unique</p>

                  {result && (
                    <div className="flex items-center justify-center space-x-2 mt-2">
                      <Badge className="bg-green-100 text-green-800 px-2 py-1">
                        {result.confidence}% Confidence
                      </Badge>
                      {result.reasoning && (
                        <Badge variant="outline" className="text-xs">
                          AI Verified
                        </Badge>
                      )}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Duplicates Found */}
        {checkState === CheckState.DUPLICATES_FOUND && result && (
          <motion.div
            key="duplicates-found"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
          >
            <Card className="border-amber-200 bg-amber-50">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <AlertTriangle className="w-6 h-6 text-amber-600" />
                    <div>
                      <h3 className="text-lg font-semibold text-amber-800">
                        Potential duplicates found
                      </h3>
                      <div className="mt-3">
                        <Badge
                          className={`${getConfidenceColor(result.confidence)} px-3 py-2 border text-sm font-medium`}
                        >
                          {result.confidence}%{' '}
                          {getConfidenceLabel(result.confidence)} Confidence
                        </Badge>
                      </div>
                    </div>
                  </div>

                  {/* Advanced Settings Toggle */}
                  <div className="flex items-center space-x-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        setShowAdvancedSettings(!showAdvancedSettings)
                      }
                    >
                      <Settings className="w-4 h-4 mr-1" />
                      Advanced
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Show duplicate contacts */}
                <div className="space-y-2">
                  {result.possibleDuplicates.map((duplicate, index) => (
                    <div
                      key={duplicate.id || index}
                      className="p-3 bg-white rounded border flex justify-between items-center"
                    >
                      <div>
                        <p className="font-medium">
                          {sanitizeText(duplicate.firstName)}{' '}
                          {sanitizeText(duplicate.lastName)}
                        </p>
                        <p className="text-sm text-gray-600">
                          {sanitizeText(duplicate.email)}
                        </p>
                        {duplicate.company && (
                          <p className="text-sm text-gray-500">
                            {sanitizeText(duplicate.company)}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col items-end space-y-1">
                        <Badge
                          className={`${getConfidenceColor(duplicate.confidence || result.confidence)} text-xs border`}
                        >
                          {duplicate.confidence || result.confidence}% match
                        </Badge>
                        {duplicate.matchReason && (
                          <span className="text-xs text-gray-500">
                            {sanitizeText(duplicate.matchReason)}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Advanced Settings */}
                {showAdvancedSettings && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="border-t pt-4"
                  >
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <h4 className="font-semibold text-sm">
                          Analysis Details
                        </h4>
                        <Badge variant="outline" className="text-xs">
                          AI-Powered Detection
                        </Badge>
                      </div>

                      {result.reasoning && (
                        <div className="bg-white rounded p-3 border">
                          <Label className="text-xs font-medium text-gray-600">
                            AI Reasoning
                          </Label>
                          <p className="text-sm mt-1">{result.reasoning}</p>
                        </div>
                      )}

                      {result.analysisDetails && (
                        <div className="grid grid-cols-2 gap-2">
                          <div className="bg-white rounded p-2 border">
                            <div className="text-xs text-gray-600">
                              Email Matches
                            </div>
                            <div className="font-medium">
                              {result.analysisDetails.emailMatches}
                            </div>
                          </div>
                          <div className="bg-white rounded p-2 border">
                            <div className="text-xs text-gray-600">
                              Name Matches
                            </div>
                            <div className="font-medium">
                              {result.analysisDetails.nameMatches}
                            </div>
                          </div>
                          <div className="bg-white rounded p-2 border">
                            <div className="text-xs text-gray-600">
                              Phone Matches
                            </div>
                            <div className="font-medium">
                              {result.analysisDetails.phoneMatches}
                            </div>
                          </div>
                          <div className="bg-white rounded p-2 border">
                            <div className="text-xs text-gray-600">
                              Overall Score
                            </div>
                            <div className="font-medium">
                              {result.analysisDetails.overallScore}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* LLM Prompt Modification */}
                      <div>
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full"
                          onClick={() => setShowPromptEditor(!showPromptEditor)}
                        >
                          <Edit3 className="w-4 h-4 mr-2" />
                          Modify Deduplication Prompt
                        </Button>

                        {showPromptEditor && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="mt-3"
                          >
                            <div className="space-y-3">
                              <Label className="text-sm">
                                Customize how the AI analyzes potential
                                duplicates:
                              </Label>
                              <Textarea
                                value={customPrompt}
                                onChange={(e) =>
                                  setCustomPrompt(e.target.value)
                                }
                                placeholder="Enter custom deduplication prompt..."
                                className="min-h-[100px] text-sm"
                                disabled={isLoadingPrompt}
                              />
                              <div className="flex space-x-2">
                                <Button
                                  size="sm"
                                  onClick={updatePrompt}
                                  disabled={
                                    isLoadingPrompt || !customPrompt.trim()
                                  }
                                >
                                  {isLoadingPrompt ? (
                                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                                  ) : null}
                                  Update & Re-analyze
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={loadCurrentPrompt}
                                  disabled={isLoadingPrompt}
                                >
                                  Reset to Default
                                </Button>
                              </div>
                            </div>
                          </motion.div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}

                {/* Action buttons */}
                {!showMergeDetails && (
                  <div className="flex space-x-3 pt-4">
                    <Button
                      onClick={() => handleAction('merge')}
                      className="flex-1"
                    >
                      <Users className="w-4 h-4 mr-2" />
                      Merge contacts
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => handleAction('create_new')}
                      className="flex-1"
                    >
                      Create as new contact
                    </Button>
                  </div>
                )}

                {/* Merge details view */}
                {showMergeDetails && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    data-testid="merge-details-view"
                    className="pt-6"
                  >
                    <div className="space-y-8">
                      <div className="text-center">
                        <h3 className="text-lg font-semibold text-foreground mb-2">
                          Choose data to keep
                        </h3>
                        <p className="text-sm text-muted-foreground">
                          Select which information to keep for each field
                        </p>
                      </div>

                      <div className="space-y-6">
                        {/* Name */}
                        <div className="space-y-3">
                          <div className="flex items-center space-x-2">
                            <div className="w-2 h-2 rounded-full bg-primary"></div>
                            <Label
                              id="name-merge-label"
                              className="text-sm font-medium text-foreground"
                            >
                              Name
                            </Label>
                          </div>
                          <div
                            role="radiogroup"
                            aria-labelledby="name-merge-label"
                            className="grid grid-cols-2 gap-3"
                          >
                            <button
                              type="button"
                              role="radio"
                              aria-checked={
                                mergeSelections.firstName === 'existing' &&
                                mergeSelections.lastName === 'existing'
                              }
                              aria-label={`Keep existing name: ${result.possibleDuplicates[0]?.firstName || 'Unknown'} ${result.possibleDuplicates[0]?.lastName || 'Contact'}`}
                              onClick={() => {
                                handleMergeSelectionChange(
                                  'firstName',
                                  'existing'
                                );
                                handleMergeSelectionChange(
                                  'lastName',
                                  'existing'
                                );
                              }}
                              className={`group relative p-4 rounded-lg border text-left transition-all ${
                                mergeSelections.firstName === 'existing' &&
                                mergeSelections.lastName === 'existing'
                                  ? 'border-primary bg-primary/5'
                                  : 'border-border hover:border-border/80 hover:bg-muted/50'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <div className="flex-1 min-w-0">
                                  <div className="text-base font-medium text-foreground truncate">
                                    {result.possibleDuplicates[0]?.firstName ||
                                      'Unknown'}{' '}
                                    {result.possibleDuplicates[0]?.lastName ||
                                      'Contact'}
                                  </div>
                                  <div className="text-xs text-muted-foreground mt-1">
                                    Current contact
                                  </div>
                                </div>
                                {mergeSelections.firstName === 'existing' &&
                                  mergeSelections.lastName === 'existing' && (
                                    <div className="ml-3 flex-shrink-0">
                                      <div className="w-5 h-5 rounded-full bg-primary flex items-center justify-center">
                                        <svg
                                          className="w-3 h-3 text-primary-foreground"
                                          fill="currentColor"
                                          viewBox="0 0 20 20"
                                        >
                                          <path
                                            fillRule="evenodd"
                                            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                            clipRule="evenodd"
                                          />
                                        </svg>
                                      </div>
                                    </div>
                                  )}
                              </div>
                            </button>

                            <button
                              type="button"
                              role="radio"
                              aria-checked={
                                mergeSelections.firstName === 'new' &&
                                mergeSelections.lastName === 'new'
                              }
                              aria-label={`Keep new name: ${contactData.firstName} ${contactData.lastName}`}
                              onClick={() => {
                                handleMergeSelectionChange('firstName', 'new');
                                handleMergeSelectionChange('lastName', 'new');
                              }}
                              className={`group relative p-4 rounded-lg border text-left transition-all ${
                                mergeSelections.firstName === 'new' &&
                                mergeSelections.lastName === 'new'
                                  ? 'border-primary bg-primary/5'
                                  : 'border-border hover:border-border/80 hover:bg-muted/50'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <div className="flex-1 min-w-0">
                                  <div className="text-base font-medium text-foreground truncate">
                                    {contactData.firstName}{' '}
                                    {contactData.lastName}
                                  </div>
                                  <div className="text-xs text-muted-foreground mt-1">
                                    New data
                                  </div>
                                </div>
                                {mergeSelections.firstName === 'new' &&
                                  mergeSelections.lastName === 'new' && (
                                    <div className="ml-3 flex-shrink-0">
                                      <div className="w-5 h-5 rounded-full bg-primary flex items-center justify-center">
                                        <svg
                                          className="w-3 h-3 text-primary-foreground"
                                          fill="currentColor"
                                          viewBox="0 0 20 20"
                                        >
                                          <path
                                            fillRule="evenodd"
                                            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                            clipRule="evenodd"
                                          />
                                        </svg>
                                      </div>
                                    </div>
                                  )}
                              </div>
                            </button>
                          </div>
                        </div>

                        {/* Company */}
                        {(result.possibleDuplicates[0]?.company ||
                          contactData.company) && (
                          <div className="space-y-3">
                            <div className="flex items-center space-x-2">
                              <div className="w-2 h-2 rounded-full bg-primary"></div>
                              <Label
                                id="company-merge-label"
                                className="text-sm font-medium text-foreground"
                              >
                                Company
                              </Label>
                            </div>
                            <div
                              role="radiogroup"
                              aria-labelledby="company-merge-label"
                              className="grid grid-cols-2 gap-3"
                            >
                              <button
                                type="button"
                                role="radio"
                                aria-checked={
                                  mergeSelections.company === 'existing'
                                }
                                aria-label={`Keep existing company: ${result.possibleDuplicates[0]?.company || 'None'}`}
                                onClick={() =>
                                  handleMergeSelectionChange(
                                    'company',
                                    'existing'
                                  )
                                }
                                className={`group relative p-4 rounded-lg border text-left transition-all ${
                                  mergeSelections.company === 'existing'
                                    ? 'border-primary bg-primary/5'
                                    : 'border-border hover:border-border/80 hover:bg-muted/50'
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <div className="flex-1 min-w-0">
                                    <div className="text-base font-medium text-foreground truncate">
                                      {result.possibleDuplicates[0]?.company ||
                                        '—'}
                                    </div>
                                    <div className="text-xs text-muted-foreground mt-1">
                                      Current contact
                                    </div>
                                  </div>
                                  {mergeSelections.company === 'existing' && (
                                    <div className="ml-3 flex-shrink-0">
                                      <div className="w-5 h-5 rounded-full bg-primary flex items-center justify-center">
                                        <svg
                                          className="w-3 h-3 text-primary-foreground"
                                          fill="currentColor"
                                          viewBox="0 0 20 20"
                                        >
                                          <path
                                            fillRule="evenodd"
                                            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                            clipRule="evenodd"
                                          />
                                        </svg>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </button>

                              <button
                                type="button"
                                role="radio"
                                aria-checked={mergeSelections.company === 'new'}
                                aria-label={`Keep new company: ${contactData.company || 'None'}`}
                                onClick={() =>
                                  handleMergeSelectionChange('company', 'new')
                                }
                                className={`group relative p-4 rounded-lg border text-left transition-all ${
                                  mergeSelections.company === 'new'
                                    ? 'border-primary bg-primary/5'
                                    : 'border-border hover:border-border/80 hover:bg-muted/50'
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <div className="flex-1 min-w-0">
                                    <div className="text-base font-medium text-foreground truncate">
                                      {contactData.company || '—'}
                                    </div>
                                    <div className="text-xs text-muted-foreground mt-1">
                                      New data
                                    </div>
                                  </div>
                                  {mergeSelections.company === 'new' && (
                                    <div className="ml-3 flex-shrink-0">
                                      <div className="w-5 h-5 rounded-full bg-primary flex items-center justify-center">
                                        <svg
                                          className="w-3 h-3 text-primary-foreground"
                                          fill="currentColor"
                                          viewBox="0 0 20 20"
                                        >
                                          <path
                                            fillRule="evenodd"
                                            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                            clipRule="evenodd"
                                          />
                                        </svg>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Job Title */}
                        {(result.possibleDuplicates[0]?.jobTitle ||
                          contactData.jobTitle) && (
                          <div className="space-y-3">
                            <div className="flex items-center space-x-2">
                              <div className="w-2 h-2 rounded-full bg-primary"></div>
                              <Label
                                id="jobtitle-merge-label"
                                className="text-sm font-medium text-foreground"
                              >
                                Job Title
                              </Label>
                            </div>
                            <div
                              role="radiogroup"
                              aria-labelledby="jobtitle-merge-label"
                              className="grid grid-cols-2 gap-3"
                            >
                              <button
                                type="button"
                                role="radio"
                                aria-checked={
                                  mergeSelections.jobTitle === 'existing'
                                }
                                aria-label={`Keep existing job title: ${result.possibleDuplicates[0]?.jobTitle || 'None'}`}
                                onClick={() =>
                                  handleMergeSelectionChange(
                                    'jobTitle',
                                    'existing'
                                  )
                                }
                                className={`group relative p-4 rounded-lg border text-left transition-all ${
                                  mergeSelections.jobTitle === 'existing'
                                    ? 'border-primary bg-primary/5'
                                    : 'border-border hover:border-border/80 hover:bg-muted/50'
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <div className="flex-1 min-w-0">
                                    <div className="text-base font-medium text-foreground truncate">
                                      {result.possibleDuplicates[0]?.jobTitle ||
                                        '—'}
                                    </div>
                                    <div className="text-xs text-muted-foreground mt-1">
                                      Current contact
                                    </div>
                                  </div>
                                  {mergeSelections.jobTitle === 'existing' && (
                                    <div className="ml-3 flex-shrink-0">
                                      <div className="w-5 h-5 rounded-full bg-primary flex items-center justify-center">
                                        <svg
                                          className="w-3 h-3 text-primary-foreground"
                                          fill="currentColor"
                                          viewBox="0 0 20 20"
                                        >
                                          <path
                                            fillRule="evenodd"
                                            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                            clipRule="evenodd"
                                          />
                                        </svg>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </button>

                              <button
                                type="button"
                                role="radio"
                                aria-checked={
                                  mergeSelections.jobTitle === 'new'
                                }
                                aria-label={`Keep new job title: ${contactData.jobTitle || 'None'}`}
                                onClick={() =>
                                  handleMergeSelectionChange('jobTitle', 'new')
                                }
                                className={`group relative p-4 rounded-lg border text-left transition-all ${
                                  mergeSelections.jobTitle === 'new'
                                    ? 'border-primary bg-primary/5'
                                    : 'border-border hover:border-border/80 hover:bg-muted/50'
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <div className="flex-1 min-w-0">
                                    <div className="text-base font-medium text-foreground truncate">
                                      {contactData.jobTitle || '—'}
                                    </div>
                                    <div className="text-xs text-muted-foreground mt-1">
                                      New data
                                    </div>
                                  </div>
                                  {mergeSelections.jobTitle === 'new' && (
                                    <div className="ml-3 flex-shrink-0">
                                      <div className="w-5 h-5 rounded-full bg-primary flex items-center justify-center">
                                        <svg
                                          className="w-3 h-3 text-primary-foreground"
                                          fill="currentColor"
                                          viewBox="0 0 20 20"
                                        >
                                          <path
                                            fillRule="evenodd"
                                            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                            clipRule="evenodd"
                                          />
                                        </svg>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Phone */}
                        {(result.possibleDuplicates[0]?.phone ||
                          contactData.phones?.[0]?.value) && (
                          <div className="space-y-3">
                            <div className="flex items-center space-x-2">
                              <div className="w-2 h-2 rounded-full bg-primary"></div>
                              <Label
                                id="phone-merge-label"
                                className="text-sm font-medium text-foreground"
                              >
                                Phone
                              </Label>
                            </div>
                            <div
                              role="radiogroup"
                              aria-labelledby="phone-merge-label"
                              className="grid grid-cols-2 gap-3"
                            >
                              <button
                                type="button"
                                role="radio"
                                aria-checked={
                                  mergeSelections.phone === 'existing'
                                }
                                aria-label={`Keep existing phone: ${result.possibleDuplicates[0]?.phone || 'None'}`}
                                onClick={() =>
                                  handleMergeSelectionChange(
                                    'phone',
                                    'existing'
                                  )
                                }
                                className={`group relative p-4 rounded-lg border text-left transition-all ${
                                  mergeSelections.phone === 'existing'
                                    ? 'border-primary bg-primary/5'
                                    : 'border-border hover:border-border/80 hover:bg-muted/50'
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <div className="flex-1 min-w-0">
                                    <div className="text-base font-medium text-foreground truncate">
                                      {result.possibleDuplicates[0]?.phone ||
                                        '—'}
                                    </div>
                                    <div className="text-xs text-muted-foreground mt-1">
                                      Current contact
                                    </div>
                                  </div>
                                  {mergeSelections.phone === 'existing' && (
                                    <div className="ml-3 flex-shrink-0">
                                      <div className="w-5 h-5 rounded-full bg-primary flex items-center justify-center">
                                        <svg
                                          className="w-3 h-3 text-primary-foreground"
                                          fill="currentColor"
                                          viewBox="0 0 20 20"
                                        >
                                          <path
                                            fillRule="evenodd"
                                            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                            clipRule="evenodd"
                                          />
                                        </svg>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </button>

                              <button
                                type="button"
                                role="radio"
                                aria-checked={mergeSelections.phone === 'new'}
                                aria-label={`Keep new phone: ${contactData.phones?.[0]?.value || 'None'}`}
                                onClick={() =>
                                  handleMergeSelectionChange('phone', 'new')
                                }
                                className={`group relative p-4 rounded-lg border text-left transition-all ${
                                  mergeSelections.phone === 'new'
                                    ? 'border-primary bg-primary/5'
                                    : 'border-border hover:border-border/80 hover:bg-muted/50'
                                }`}
                              >
                                <div className="flex items-center justify-between">
                                  <div className="flex-1 min-w-0">
                                    <div className="text-base font-medium text-foreground truncate">
                                      {contactData.phones?.[0]?.value || '—'}
                                    </div>
                                    <div className="text-xs text-muted-foreground mt-1">
                                      New data
                                    </div>
                                  </div>
                                  {mergeSelections.phone === 'new' && (
                                    <div className="ml-3 flex-shrink-0">
                                      <div className="w-5 h-5 rounded-full bg-primary flex items-center justify-center">
                                        <svg
                                          className="w-3 h-3 text-primary-foreground"
                                          fill="currentColor"
                                          viewBox="0 0 20 20"
                                        >
                                          <path
                                            fillRule="evenodd"
                                            d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
                                            clipRule="evenodd"
                                          />
                                        </svg>
                                      </div>
                                    </div>
                                  )}
                                </div>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </motion.div>
                )}
              </CardContent>
            </Card>
          </motion.div>
        )}

        {/* Error State */}
        {checkState === CheckState.ERROR && (
          <motion.div
            key="error"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
          >
            <Card className="border-red-200 bg-red-50">
              <CardContent className="py-6">
                <div className="text-center space-y-4">
                  <AlertTriangle className="w-12 h-12 mx-auto text-red-500" />
                  <h3 className="text-lg font-semibold text-red-800">
                    Unable to check for duplicates
                  </h3>
                  <p className="text-red-700">{error}</p>

                  <div className="flex space-x-3 justify-center">
                    <Button variant="outline" onClick={handleRetry}>
                      Retry
                    </Button>
                    <Button onClick={handleSkip}>Skip duplicate check</Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};
