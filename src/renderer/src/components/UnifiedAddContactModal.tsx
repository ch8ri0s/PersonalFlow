import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { X, Plus, GripVertical, Trash2, Check, AlertCircle, Loader2, Building2, ChevronDown } from 'lucide-react';
import { Reorder, AnimatePresence } from 'framer-motion';
import {
  UnifiedContactModalProps,
  UnifiedContactFormData,
  ContactMethodEntry,
  MeetingIDEntry,
  ContactModalState,
  ValidationState,
  ValidationError,
  DuplicateContact,
  DuplicateCheckResult,
  EnrichmentData
} from '../types/UnifiedContactModal';
import {
  validateContactForm,
  validateField,
  validateEmail,
  validatePhoneNumber,
  validateLinkedInUrl,
  validateMeetingId,
  contactValidationRules,
  formatPhoneNumber,
  formatPhoneNumberForStorage,
  extractDomainFromEmail,
  generateContactMethodId,
  detectChanges,
  createDebouncedValidator,
  VALIDATION_CONSTANTS
} from '../utils/contactValidation';
import { convertSuggestionToFormData } from '../utils/suggestionDataConverter';
import { logger } from '../utils/logger';
import { MergeContactDialog } from './MergeContactDialog';
import { LinkedInEnrichment } from './LinkedInEnrichment';
import { CompanyAutocomplete } from './CompanyAutocomplete';
import { 
  checkForDuplicates, 
  getHighestConfidenceDuplicate, 
  shouldShowMergeDialog, 
  DuplicateChecker 
} from '../utils/duplicateDetection';


const UnifiedAddContactModal: React.FC<UnifiedContactModalProps> = ({
  open,
  onOpenChange,
  onSubmit,
  mode = 'create',
  initialData = {},
  enrichmentData,
  source = 'navigation',
  loading = false,
  onDraftSave,
  suggestionData
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const firstInputRef = useRef<HTMLInputElement>(null);
  
  // Initialize form data
  const createInitialFormData = (): UnifiedContactFormData => ({
    firstName: '',
    lastName: '',
    displayName: '',
    emails: [{ id: 'email-0', value: '', isPrimary: true }],
    phones: [{ id: 'phone-0', value: '', isPrimary: true }],
    addresses: [],
    meetingIds: [],
    company: '',
    jobTitle: '',
    linkedinUrl: '',
    notes: ''
  });

  const [modalState, setModalState] = useState<ContactModalState>({
    mode,
    formData: createInitialFormData(),
    validation: {
      errors: {},
      isValid: false,
      isValidating: false
    },
    duplicateCheck: null,
    isDirty: false,
    isSubmitting: false,
    showAddAnother: false,
    isEnrichmentLoading: false
  });

  // Company autocomplete state
  const [companyOptions, setCompanyOptions] = useState<CompanyOption[]>([]);
  const [showCompanyDropdown, setShowCompanyDropdown] = useState(false);
  const [isLoadingCompanies, setIsLoadingCompanies] = useState(false);
  const companyInputRef = useRef<HTMLInputElement>(null);
  const companyDropdownRef = useRef<HTMLDivElement>(null);

  // Deduplication state
  const [showDuplicateDialog, setShowDuplicateDialog] = useState(false);
  const [isCheckingDuplicates, setIsCheckingDuplicates] = useState(false);
  
  // Merge functionality state
  const [showMergeDialog, setShowMergeDialog] = useState(false);
  const [selectedDuplicateForMerge, setSelectedDuplicateForMerge] = useState<DuplicateContact | null>(null);

  // Utility instances with debouncing
  const duplicateCheckerRef = useRef(new DuplicateChecker(500));
  const companySearcherRef = useRef(new CompanySearcher(300));

  // LinkedIn enrichment state
  const [isLinkedInEnriching, setIsLinkedInEnriching] = useState(false);
  const [linkedInSuggestions, setLinkedInSuggestions] = useState<Array<{
    field: string;
    currentValue: string;
    suggestedValue: string;
    confidence: number;
  }>>([]);
  const [showLinkedInSuggestions, setShowLinkedInSuggestions] = useState(false);

  // Create stable references for data objects using JSON serialization
  const initialDataString = useMemo(() => JSON.stringify(initialData), [JSON.stringify(initialData)]);
  const enrichmentDataString = useMemo(() => JSON.stringify(enrichmentData), [JSON.stringify(enrichmentData)]);
  const suggestionDataString = useMemo(() => JSON.stringify(suggestionData), [JSON.stringify(suggestionData)]);
  
  // Track previous values to prevent unnecessary re-initialization
  const prevOpenRef = useRef(open);
  const initialDataStringRef = useRef(initialDataString);
  const enrichmentDataStringRef = useRef(enrichmentDataString);
  const suggestionDataStringRef = useRef(suggestionDataString);
  
  // Track contact ID to detect when switching between contacts
  const contactIdRef = useRef<string | null>(null);
  const currentContactId = initialData?.firstName && initialData?.lastName 
    ? `${initialData.firstName}-${initialData.lastName}-${JSON.stringify(initialData.emails)}-${JSON.stringify(initialData.phones)}`
    : null;
  
  // Initialize form data when modal opens
  useEffect(() => {
    // Only initialize if modal is transitioning from closed to open
    // or if the data has actually changed (not just a new object reference)
    const isOpening = open && !prevOpenRef.current;
    const hasInitialDataChanged = initialDataString !== initialDataStringRef.current;
    const hasEnrichmentDataChanged = enrichmentDataString !== enrichmentDataStringRef.current;
    const hasSuggestionDataChanged = suggestionDataString !== suggestionDataStringRef.current;
    const hasModeChanged = mode !== (modalState.mode || 'create');
    const hasContactChanged = currentContactId !== contactIdRef.current;
    
    logger.debug('UnifiedAddContactModal useEffect triggered', {
      open,
      isOpening,
      hasInitialDataChanged,
      hasEnrichmentDataChanged,
      hasSuggestionDataChanged,
      hasModeChanged,
      hasContactChanged,
      currentContactId,
      previousContactId: contactIdRef.current,
      initialData,
      mode,
      currentMode: modalState.mode,
      willReinitialize: open && (isOpening || hasInitialDataChanged || hasEnrichmentDataChanged || hasSuggestionDataChanged || hasModeChanged || hasContactChanged || !modalState.formData.firstName),
      hasFormData: !!modalState.formData.firstName
    });
    
    // Always initialize if modal is open and we have initial data, or any of the change conditions are met
    if (open && (isOpening || hasInitialDataChanged || hasEnrichmentDataChanged || hasSuggestionDataChanged || hasModeChanged || hasContactChanged || !modalState.formData.firstName)) {
      const baseFormData = createInitialFormData();
      let formData = { ...baseFormData, ...initialData };
      
      logger.debug('Initializing form data', { baseFormData, initialData, formData });

      // Apply suggestion data if provided (generic handling)
      if (suggestionData && suggestionData.data) {
        logger.info(`Processing ${suggestionData.source} suggestion data`, { 
          source: suggestionData.source,
          hasData: !!suggestionData.data,
          confidence: suggestionData.confidence 
        });
        const suggestionFormData = convertSuggestionToFormData(suggestionData.data, {
          source: suggestionData.source,
          confidence: suggestionData.confidence,
          includeNotes: true
        });
        logger.debug('Converted suggestion to form data', { suggestionFormData });
        formData = { ...formData, ...suggestionFormData };
      }

      // Apply enrichment data if provided (takes precedence over suggestion data)
      if (enrichmentData) {
        formData = { ...formData, ...enrichmentData.fields };
      }

      // Validate initial data using shared validation
      const validationResult = validateContactForm(formData);
      const errors: Record<string, ValidationError> = {};
      
      // Convert validation errors to modal error format
      Object.entries(validationResult.errors).forEach(([key, error]) => {
        errors[key] = {
          field: error.field,
          message: error.message,
          severity: error.severity
        };
      });
      
      const isValid = validationResult.isValid;
      
      setModalState(prev => ({
        ...prev,
        mode,
        formData,
        isDirty: false,
        validation: { errors, isValid, isValidating: false }
      }));

      // Focus first input after modal opens
      if (isOpening) {
        setTimeout(() => {
          firstInputRef.current?.focus();
        }, 150);
      }
    }
    
    // Update the refs
    prevOpenRef.current = open;
    initialDataStringRef.current = initialDataString;
    enrichmentDataStringRef.current = enrichmentDataString;
    suggestionDataStringRef.current = suggestionDataString;
    contactIdRef.current = currentContactId;
  }, [open, mode, initialDataString, enrichmentDataString, suggestionDataString, currentContactId]); // Use stable string references

  const handleClose = useCallback(() => {
    if (modalState.isDirty && onDraftSave) {
      onDraftSave(modalState.formData);
    }
    onOpenChange(false);
  }, [modalState, onDraftSave, onOpenChange]);

  // Handle escape key
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        handleClose();
      }
    };

    if (open) {
      document.addEventListener('keydown', handleEscape);
    }

    return () => {
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open, handleClose]);

  const handleOverlayClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      handleClose();
    }
  };

  // Form field updates
  const updateFormField = useCallback((field: keyof UnifiedContactFormData, value: any) => {
    setModalState(prev => {
      const newFormData = { ...prev.formData, [field]: value };
      
      // Run validation using shared utilities
      const validationResult = validateContactForm(newFormData);
      const errors: Record<string, ValidationError> = {};
      
      // Convert validation errors to modal error format
      Object.entries(validationResult.errors).forEach(([key, error]) => {
        errors[key] = {
          field: error.field,
          message: error.message,
          severity: error.severity
        };
      });
      
      const isValid = validationResult.isValid;
      
      return {
        ...prev,
        formData: newFormData,
        isDirty: true,
        validation: {
          errors,
          isValid,
          isValidating: false
        }
      };
    });
  }, []);

  // Contact method management functions
  const addContactMethod = useCallback((type: 'emails' | 'phones' | 'addresses') => {
    setModalState(prev => {
      const newEntry: ContactMethodEntry = {
        id: generateContactMethodId(type),
        value: '',
        isPrimary: prev.formData[type].length === 0
      };
      
      const newFormData = {
        ...prev.formData,
        [type]: [...prev.formData[type], newEntry]
      };
      
      // Run validation
      const validationResult = validateContactForm(newFormData);
      const errors: Record<string, ValidationError> = {};
      
      Object.entries(validationResult.errors).forEach(([key, error]) => {
        errors[key] = {
          field: error.field,
          message: error.message,
          severity: error.severity
        };
      });
      
      return {
        ...prev,
        formData: newFormData,
        isDirty: true,
        validation: {
          errors,
          isValid: validationResult.isValid,
          isValidating: false
        }
      };
    });
  }, []);

  const removeContactMethod = useCallback((type: 'emails' | 'phones' | 'addresses', id: string) => {
    setModalState(prev => {
      const items = prev.formData[type].filter(item => item.id !== id);
      
      // If we removed the primary item, make the first remaining item primary
      if (items.length > 0 && !items.some(item => item.isPrimary)) {
        items[0] = { ...items[0], isPrimary: true };
      }
      
      const newFormData = {
        ...prev.formData,
        [type]: items
      };
      
      // Run validation
      const validationResult = validateContactForm(newFormData);
      const errors: Record<string, ValidationError> = {};
      
      Object.entries(validationResult.errors).forEach(([key, error]) => {
        errors[key] = {
          field: error.field,
          message: error.message,
          severity: error.severity
        };
      });
      
      return {
        ...prev,
        formData: newFormData,
        isDirty: true,
        validation: {
          errors,
          isValid: validationResult.isValid,
          isValidating: false
        }
      };
    });
  }, []);

  const updateContactMethod = useCallback((type: 'emails' | 'phones' | 'addresses', id: string, value: string) => {
    setModalState(prev => {
      const items = prev.formData[type].map(item => 
        item.id === id ? { ...item, value } : item
      );
      
      const newFormData = {
        ...prev.formData,
        [type]: items
      };
      
      // Run validation
      const validationResult = validateContactForm(newFormData);
      const errors: Record<string, ValidationError> = {};
      
      Object.entries(validationResult.errors).forEach(([key, error]) => {
        errors[key] = {
          field: error.field,
          message: error.message,
          severity: error.severity
        };
      });
      
      return {
        ...prev,
        formData: newFormData,
        isDirty: true,
        validation: {
          errors,
          isValid: validationResult.isValid,
          isValidating: false
        }
      };
    });
  }, []);

  // Meeting ID management functions
  const addMeetingId = useCallback(() => {
    setModalState(prev => {
      const newEntry: MeetingIDEntry = {
        id: generateContactMethodId('meeting'),
        platform: 'zoom',
        meetingId: '',
        isPrimary: prev.formData.meetingIds.length === 0
      };
      
      const newFormData = {
        ...prev.formData,
        meetingIds: [...prev.formData.meetingIds, newEntry]
      };
      
      return {
        ...prev,
        formData: newFormData,
        isDirty: true
      };
    });
  }, []);

  const removeMeetingId = useCallback((id: string) => {
    setModalState(prev => {
      const items = prev.formData.meetingIds.filter(item => item.id !== id);
      
      // If we removed the primary item, make the first remaining item primary
      if (items.length > 0 && !items.some(item => item.isPrimary)) {
        items[0] = { ...items[0], isPrimary: true };
      }
      
      const newFormData = {
        ...prev.formData,
        meetingIds: items
      };
      
      return {
        ...prev,
        formData: newFormData,
        isDirty: true
      };
    });
  }, []);

  const updateMeetingId = useCallback((id: string, field: keyof MeetingIDEntry, value: any) => {
    setModalState(prev => {
      const items = prev.formData.meetingIds.map(item => 
        item.id === id ? { ...item, [field]: value } : item
      );
      
      const newFormData = {
        ...prev.formData,
        meetingIds: items
      };
      
      return {
        ...prev,
        formData: newFormData,
        isDirty: true
      };
    });
  }, []);

  // Company autocomplete search
  const handleCompanySearch = useCallback(async (query: string) => {
    if (!query || query.length < 2) {
      setCompanyOptions([]);
      setShowCompanyDropdown(false);
      return;
    }

    setIsLoadingCompanies(true);
    try {
      // Call backend company autocomplete service
      const api = window.api as any;
      if (api && api.invoke) {
        const results = await api.invoke('company:autocomplete', query, 10);
        setCompanyOptions(results || []);
        setShowCompanyDropdown(true);
      }
    } catch (error) {
      console.error('Company autocomplete search failed:', error);
      setCompanyOptions([]);
    } finally {
      setIsLoadingCompanies(false);
    }
  }, []);

  // Handle company selection
  const handleCompanySelect = useCallback(async (company: CompanyOption) => {
    if (company.isExisting) {
      // Select existing company
      updateFormField('company', company.name);
    } else {
      // Create new company
      try {
        const api = window.api as any;
        if (api && api.invoke) {
          const newCompany = await api.invoke('company:create', {
            name: company.name,
            domain: company.domain,
            industry: company.industry,
            description: company.description
          });
          updateFormField('company', newCompany.name);
        }
      } catch (error) {
        console.error('Failed to create company:', error);
        // Fallback to just setting the name
        updateFormField('company', company.name);
      }
    }
    
    setShowCompanyDropdown(false);
    setCompanyOptions([]);
  }, [updateFormField]);

  // Check for duplicates before submission using utility
  const checkForDuplicatesInternal = useCallback(async (): Promise<boolean> => {
    setIsCheckingDuplicates(true);
    try {
      const duplicateResult = await checkForDuplicates(modalState.formData);
      
      setModalState(prev => ({
        ...prev,
        duplicateCheck: duplicateResult
      }));

      if (shouldShowMergeDialog(duplicateResult)) {
        const bestMatch = getHighestConfidenceDuplicate(duplicateResult.possibleDuplicates);
        if (bestMatch) {
          setSelectedDuplicateForMerge(bestMatch);
          setShowMergeDialog(true);
          return false; // Block submission
        }
      }
      
      return true; // Allow submission
    } catch (error) {
      logger.error('Duplicate check failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        formData: modalState.formData
      });
      return true; // Allow submission on error
    } finally {
      setIsCheckingDuplicates(false);
    }
  }, [modalState.formData]);

  // Handle duplicate resolution (deprecated - now handled by MergeContactDialog)
  const handleDuplicateResolution = useCallback((action: 'merge' | 'create-separate' | 'cancel') => {
    if (action === 'create-separate') {
      // Continue with creation
      setShowDuplicateDialog(false);
      // Proceed with submission
      handleSubmitInternal(true);
    } else {
      // Cancel
      setShowDuplicateDialog(false);
    }
  }, []);

  // Handle merge completion from MergeContactDialog
  const handleMergeComplete = useCallback((mergedData: UnifiedContactFormData) => {
    // Update form with merged data and close modal
    setModalState(prev => ({
      ...prev,
      formData: mergedData
    }));
    onOpenChange(false);
  }, [onOpenChange]);

  // LinkedIn enrichment handler
  const handleLinkedInEnrichment = useCallback(async (linkedinUrl: string) => {
    if (!linkedinUrl.trim()) {
      setLinkedInSuggestions([]);
      setShowLinkedInSuggestions(false);
      return;
    }

    const validation = validateLinkedInURL(linkedinUrl);
    if (!validation.isValid) {
      logger.warn('Invalid LinkedIn URL for enrichment', { url: linkedinUrl, error: validation.error });
      return;
    }

    setIsLinkedInEnriching(true);
    setShowLinkedInSuggestions(false);

    try {
      logger.info('Starting LinkedIn enrichment', { url: validation.cleanUrl });
      
      const result = await enrichFromLinkedIn(validation.cleanUrl!);
      
      if (result.success && result.profile) {
        const suggestions = getLinkedInFieldSuggestions(result.profile, modalState.formData);
        
        if (suggestions.length > 0) {
          setLinkedInSuggestions(suggestions);
          setShowLinkedInSuggestions(true);
          
          logger.info('LinkedIn enrichment suggestions generated', {
            suggestionsCount: suggestions.length,
            suggestions: suggestions.map(s => ({ field: s.field, confidence: s.confidence }))
          });
        } else {
          logger.info('No LinkedIn enrichment suggestions (data already matches)', { 
            profile: result.profile 
          });
        }
      } else {
        logger.warn('LinkedIn enrichment failed or returned no data', { 
          success: result.success, 
          error: result.error 
        });
      }
    } catch (error) {
      logger.error('LinkedIn enrichment error', {
        error: error instanceof Error ? error.message : 'Unknown error',
        url: linkedinUrl
      });
    } finally {
      setIsLinkedInEnriching(false);
    }
  }, [modalState.formData]);

  // Apply LinkedIn suggestion
  const applyLinkedInSuggestion = useCallback((field: string, value: string) => {
    updateFormField(field, value);
    
    // Remove applied suggestion from list
    setLinkedInSuggestions(prev => prev.filter(s => s.field !== field));
    
    // Hide suggestions if none left
    if (linkedInSuggestions.length <= 1) {
      setShowLinkedInSuggestions(false);
    }
  }, [updateFormField, linkedInSuggestions.length]);

  // Dismiss all LinkedIn suggestions
  const dismissLinkedInSuggestions = useCallback(() => {
    setLinkedInSuggestions([]);
    setShowLinkedInSuggestions(false);
  }, []);

  // Click outside handler for company dropdown
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        companyDropdownRef.current &&
        !companyDropdownRef.current.contains(event.target as Node) &&
        companyInputRef.current &&
        !companyInputRef.current.contains(event.target as Node)
      ) {
        setShowCompanyDropdown(false);
      }
    };

    if (showCompanyDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showCompanyDropdown]);

  // All contact method and meeting ID management functions are handled above in the comprehensive section

  // Validation using shared utilities
  const validateForm = useCallback((): boolean => {
    const validationResult = validateContactForm(modalState.formData);
    const errors: Record<string, ValidationError> = {};
    
    // Convert validation errors to modal error format
    Object.entries(validationResult.errors).forEach(([key, error]) => {
      errors[key] = {
        field: error.field,
        message: error.message,
        severity: error.severity
      };
    });

    setModalState(prev => ({
      ...prev,
      validation: {
        errors,
        isValid: validationResult.isValid,
        isValidating: false
      }
    }));
    
    return validationResult.isValid;
  }, [modalState.formData]);

  // Form submission with duplicate checking
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleSubmitInternal(false);
  };

  const handleSubmitInternal = async (skipDuplicateCheck: boolean = false) => {
    if (!validateForm()) {
      return;
    }

    // Check for duplicates unless explicitly skipped
    if (!skipDuplicateCheck) {
      const canProceed = await checkForDuplicatesInternal();
      if (!canProceed) {
        return; // Duplicate dialog will handle next steps
      }
    }

    setModalState(prev => ({ ...prev, isSubmitting: true }));

    try {
      await onSubmit(modalState.formData);
      
      if (modalState.showAddAnother) {
        // Reset form but keep modal open
        setModalState(prev => ({
          ...prev,
          formData: createInitialFormData(),
          isDirty: false,
          isSubmitting: false,
          validation: { errors: {}, isValid: false, isValidating: false },
          duplicateCheck: null
        }));
        setTimeout(() => {
          firstInputRef.current?.focus();
        }, 100);
      } else {
        onOpenChange(false);
      }
    } catch (error) {
      console.error('Error submitting contact:', error);
      setModalState(prev => ({ ...prev, isSubmitting: false }));
    }
  };

  // Handle reordering with proper state update
  const handleContactMethodReorder = useCallback((type: 'emails' | 'phones' | 'addresses', newItems: ContactMethodEntry[]) => {
    // Update primary designation - first item is always primary
    const updatedItems = newItems.map((item, index) => ({
      ...item,
      isPrimary: index === 0
    }));

    setModalState(prev => {
      const newFormData = {
        ...prev.formData,
        [type]: updatedItems
      };
      
      // Run validation
      const validationResult = validateContactForm(newFormData);
      const errors: Record<string, ValidationError> = {};
      
      Object.entries(validationResult.errors).forEach(([key, error]) => {
        errors[key] = {
          field: error.field,
          message: error.message,
          severity: error.severity
        };
      });
      
      return {
        ...prev,
        formData: newFormData,
        isDirty: true,
        validation: {
          errors,
          isValid: validationResult.isValid,
          isValidating: false
        }
      };
    });
  }, []);

  // Handle meeting ID reordering
  const handleMeetingIdReorder = useCallback((newItems: MeetingIDEntry[]) => {
    // Update primary designation - first item is always primary
    const updatedItems = newItems.map((item, index) => ({
      ...item,
      isPrimary: index === 0
    }));

    setModalState(prev => {
      const newFormData = {
        ...prev.formData,
        meetingIds: updatedItems
      };
      
      // Run validation
      const validationResult = validateContactForm(newFormData);
      const errors: Record<string, ValidationError> = {};
      
      Object.entries(validationResult.errors).forEach(([key, error]) => {
        errors[key] = {
          field: error.field,
          message: error.message,
          severity: error.severity
        };
      });
      
      return {
        ...prev,
        formData: newFormData,
        isDirty: true,
        validation: {
          errors,
          isValid: validationResult.isValid,
          isValidating: false
        }
      };
    });
  }, []);

  // Render contact method list with Framer Motion drag-and-drop
  const renderContactMethodList = (
    type: 'emails' | 'phones' | 'addresses',
    items: ContactMethodEntry[],
    placeholder: string,
    label: string,
    inputType: string = 'text'
  ) => (
    <div className="space-y-3">
      <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
        {label}
      </label>
      <div className="space-y-2">
        <Reorder.Group 
          axis="y" 
          values={items} 
          onReorder={(newItems) => handleContactMethodReorder(type, newItems)}
          className="space-y-2"
        >
          <AnimatePresence>
            {items.map((item, index) => (
              <Reorder.Item
                key={item.id}
                value={item}
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="flex items-center gap-2 p-2 rounded-lg bg-white/50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 group hover:border-zinc-300 dark:hover:border-zinc-600 transition-colors cursor-grab active:cursor-grabbing"
                whileDrag={{ 
                  scale: 1.02, 
                  boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)",
                  zIndex: 10
                }}
              >
                <GripVertical className="w-4 h-4 text-zinc-400 transition-opacity opacity-60 group-hover:opacity-100" />
                
                <div className="flex-1 relative">
                  <input
                    type={inputType}
                    value={item.value}
                    onChange={(e) => updateContactMethod(type, item.id, e.target.value)}
                    className="w-full bg-transparent text-sm outline-none placeholder-zinc-500 text-zinc-800 dark:text-zinc-200"
                    placeholder={placeholder}
                  />
                  {item.isPrimary && (
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-indigo-600 dark:text-indigo-400 font-medium">
                      Primary
                    </span>
                  )}
                </div>
                
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeContactMethod(type, item.id)}
                    className="text-zinc-500 hover:text-red-600 transition opacity-0 group-hover:opacity-100"
                    aria-label="Remove"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </Reorder.Item>
            ))}
          </AnimatePresence>
        </Reorder.Group>
        
        <button
          type="button"
          onClick={() => addContactMethod(type)}
          className="flex items-center gap-2 text-sm text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 transition"
        >
          <Plus className="w-4 h-4" />
          Add {label.toLowerCase().substring(0, label.length - 1)}
        </button>
      </div>
    </div>
  );

  // Render meeting IDs with Framer Motion drag-and-drop
  const renderMeetingIds = () => (
    <div className="space-y-3">
      <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">
        Meeting IDs
      </label>
      <div className="space-y-2">
        <Reorder.Group 
          axis="y" 
          values={modalState.formData.meetingIds} 
          onReorder={handleMeetingIdReorder}
          className="space-y-2"
        >
          <AnimatePresence>
            {modalState.formData.meetingIds.map((meeting, index) => (
              <Reorder.Item
                key={meeting.id}
                value={meeting}
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="flex items-center gap-2 p-2 rounded-lg bg-white/50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 group hover:border-zinc-300 dark:hover:border-zinc-600 transition-colors cursor-grab active:cursor-grabbing"
                whileDrag={{ 
                  scale: 1.02, 
                  boxShadow: "0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 10px 10px -5px rgba(0, 0, 0, 0.04)",
                  zIndex: 10
                }}
              >
                <GripVertical className="w-4 h-4 text-zinc-400 transition-opacity opacity-60 group-hover:opacity-100" />
                
                <select
                  value={meeting.platform}
                  onChange={(e) => updateMeetingId(meeting.id, 'platform', e.target.value as any)}
                  className="bg-transparent text-sm outline-none text-zinc-800 dark:text-zinc-200 min-w-0"
                >
                  <option value="zoom">Zoom</option>
                  <option value="google-meet">Google Meet</option>
                  <option value="teams">Teams</option>
                  <option value="webex">WebEx</option>
                  <option value="other">Other</option>
                </select>
                
                <input
                  type="text"
                  value={meeting.meetingId}
                  onChange={(e) => updateMeetingId(meeting.id, 'meetingId', e.target.value)}
                  className="flex-1 bg-transparent text-sm outline-none placeholder-zinc-500 text-zinc-800 dark:text-zinc-200"
                  placeholder="Meeting ID or URL"
                />
                
                {meeting.isPrimary && (
                  <span className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">
                    Primary
                  </span>
                )}
                
                <button
                  type="button"
                  onClick={() => removeMeetingId(meeting.id)}
                  className="text-zinc-500 hover:text-red-600 transition opacity-0 group-hover:opacity-100"
                  aria-label="Remove"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </Reorder.Item>
            ))}
          </AnimatePresence>
        </Reorder.Group>
        
        <button
          type="button"
          onClick={addMeetingId}
          className="flex items-center gap-2 text-sm text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 transition"
        >
          <Plus className="w-4 h-4" />
          Add meeting ID
        </button>
      </div>
    </div>
  );

  const getModalTitle = () => {
    switch (modalState.mode) {
      case 'edit':
        return 'Update Contact';
      case 'quick-add':
        return 'Quick Add Contact';
      default:
        return 'Add New Contact';
    }
  };

  const getSourceBadge = () => {
    if (suggestionData?.source === 'gmail') return 'Via Gmail';
    if (suggestionData?.source === 'linkedin') return 'Via LinkedIn';
    if (suggestionData?.source === 'office365') return 'Via Office 365';
    if (source === 'suggestion') return 'Via Suggestion';
    return null;
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50">
      {/* Overlay */}
      <div
        className="fixed inset-0 bg-zinc-900/20 backdrop-blur-sm transition-opacity"
        onClick={handleOverlayClick}
      />
      
      {/* Modal */}
      <div className="fixed inset-0 flex items-start justify-center pt-8 overflow-y-auto pointer-events-none">
        <div
          ref={modalRef}
          className="w-full max-w-4xl mx-4 max-h-[calc(100vh-4rem)] flex flex-col overflow-hidden rounded-2xl border border-white/30 bg-white/90 dark:bg-zinc-900/90 backdrop-blur-xl shadow-2xl ring-1 ring-white/20 dark:ring-zinc-800 pointer-events-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modalTitle"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-white/20 dark:border-zinc-800">
            <div className="flex items-center gap-3">
              <h2 id="modalTitle" className="text-xl font-semibold tracking-tight text-zinc-800 dark:text-zinc-200">
                {getModalTitle()}
              </h2>
              {getSourceBadge() && (
                <span className="px-2 py-1 text-xs font-medium bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300 rounded-full">
                  {getSourceBadge()}
                </span>
              )}
            </div>
            <button
              onClick={handleClose}
              className="text-zinc-600 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition"
              aria-label="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 p-6">
              {/* Column 1: Basic Information */}
              <div className="space-y-4">
                <h3 className="text-sm font-medium text-zinc-700 dark:text-zinc-300 border-b border-zinc-200 dark:border-zinc-700 pb-2">
                  Basic Information
                </h3>
                
                <div className="space-y-3">
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      First Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      ref={firstInputRef}
                      required
                      value={modalState.formData.firstName}
                      onChange={(e) => updateFormField('firstName', e.target.value)}
                      className="w-full rounded-lg bg-white/50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 focus:border-indigo-500 dark:focus:border-indigo-400 px-3 py-2 text-sm outline-none transition text-zinc-800 dark:text-zinc-200 placeholder-zinc-500"
                      placeholder="Dana"
                    />
                    {modalState.validation.errors.firstName && (
                      <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                        {modalState.validation.errors.firstName.message}
                      </p>
                    )}
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Last Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      required
                      value={modalState.formData.lastName}
                      onChange={(e) => updateFormField('lastName', e.target.value)}
                      className="w-full rounded-lg bg-white/50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 focus:border-indigo-500 dark:focus:border-indigo-400 px-3 py-2 text-sm outline-none transition text-zinc-800 dark:text-zinc-200 placeholder-zinc-500"
                      placeholder="Scully"
                    />
                    {modalState.validation.errors.lastName && (
                      <p className="text-xs text-red-600 dark:text-red-400 mt-1">
                        {modalState.validation.errors.lastName.message}
                      </p>
                    )}
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Display Name
                    </label>
                    <input
                      value={modalState.formData.displayName || ''}
                      onChange={(e) => updateFormField('displayName', e.target.value)}
                      className="w-full rounded-lg bg-white/50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 focus:border-indigo-500 dark:focus:border-indigo-400 px-3 py-2 text-sm outline-none transition text-zinc-800 dark:text-zinc-200 placeholder-zinc-500"
                      placeholder="Optional display name"
                    />
                  </div>
                </div>
              </div>

              {/* Column 2: Contact Methods */}
              <div className="space-y-4">
                <h3 className="text-sm font-medium text-zinc-700 dark:text-zinc-300 border-b border-zinc-200 dark:border-zinc-700 pb-2">
                  Contact Methods
                </h3>
                
                {renderContactMethodList('emails', modalState.formData.emails, 'jane@doe.com', 'Emails', 'email')}
                {renderContactMethodList('phones', modalState.formData.phones, '+1 555-1234', 'Phone Numbers', 'tel')}
                {renderContactMethodList('addresses', modalState.formData.addresses, '123 Main St, City, State', 'Addresses')}
              </div>

              {/* Column 3: Professional & Communication */}
              <div className="space-y-4">
                <h3 className="text-sm font-medium text-zinc-700 dark:text-zinc-300 border-b border-zinc-200 dark:border-zinc-700 pb-2">
                  Professional
                </h3>
                
                <div className="space-y-3">
                  <div className="relative">
                    <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Company
                    </label>
                    <div className="relative">
                      <input
                        ref={companyInputRef}
                        value={modalState.formData.company}
                        onChange={(e) => {
                          const value = e.target.value;
                          updateFormField('company', value);
                          if (value.length >= 2) {
                            handleCompanySearch(value);
                          } else {
                            setCompanyOptions([]);
                            setShowCompanyDropdown(false);
                          }
                        }}
                        onFocus={() => {
                          if (modalState.formData.company.length >= 2) {
                            handleCompanySearch(modalState.formData.company);
                          }
                        }}
                        className="w-full rounded-lg bg-white/50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 focus:border-indigo-500 dark:focus:border-indigo-400 px-3 py-2 pr-8 text-sm outline-none transition text-zinc-800 dark:text-zinc-200 placeholder-zinc-500"
                        placeholder="Acme Inc."
                        autoComplete="off"
                      />
                      <div className="absolute inset-y-0 right-0 flex items-center pr-2">
                        {isLoadingCompanies ? (
                          <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
                        ) : (
                          <Building2 className="w-4 h-4 text-zinc-400" />
                        )}
                      </div>
                    </div>
                    
                    {/* Company Autocomplete Dropdown */}
                    {showCompanyDropdown && companyOptions.length > 0 && (
                      <div
                        ref={companyDropdownRef}
                        className="absolute z-50 w-full mt-1 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg shadow-lg max-h-60 overflow-y-auto"
                      >
                        {companyOptions.map((company, index) => (
                          <button
                            key={company.id || `${company.name}-${index}`}
                            type="button"
                            onClick={() => handleCompanySelect(company)}
                            className="w-full px-3 py-2 text-left hover:bg-zinc-100 dark:hover:bg-zinc-700 flex items-center gap-2 first:rounded-t-lg last:rounded-b-lg"
                          >
                            {company.isExisting ? (
                              <Building2 className="w-4 h-4 text-indigo-500 flex-shrink-0" />
                            ) : (
                              <Plus className="w-4 h-4 text-green-500 flex-shrink-0" />
                            )}
                            <div className="flex-1 min-w-0">
                              <div className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                                {company.name}
                              </div>
                              {company.domain && (
                                <div className="text-xs text-zinc-500 dark:text-zinc-400">
                                  {company.domain}
                                  {company.employees && ` • ${company.employees} employees`}
                                </div>
                              )}
                              {company.description && (
                                <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                                  {company.description}
                                </div>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      Job Title
                    </label>
                    <input
                      value={modalState.formData.jobTitle}
                      onChange={(e) => updateFormField('jobTitle', e.target.value)}
                      className="w-full rounded-lg bg-white/50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 focus:border-indigo-500 dark:focus:border-indigo-400 px-3 py-2 text-sm outline-none transition text-zinc-800 dark:text-zinc-200 placeholder-zinc-500"
                      placeholder="Software Engineer"
                    />
                  </div>
                  
                  <div>
                    <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                      LinkedIn URL
                    </label>
                    <div className="relative">
                      <input
                        value={modalState.formData.linkedinUrl}
                        onChange={(e) => updateFormField('linkedinUrl', e.target.value)}
                        onBlur={(e) => handleLinkedInEnrichment(e.target.value)}
                        className="w-full rounded-lg bg-white/50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 focus:border-indigo-500 dark:focus:border-indigo-400 px-3 py-2 text-sm outline-none transition text-zinc-800 dark:text-zinc-200 placeholder-zinc-500 pr-10"
                        placeholder="https://linkedin.com/in/username"
                      />
                      {isLinkedInEnriching && (
                        <div className="absolute right-3 top-1/2 transform -translate-y-1/2">
                          <Loader2 className="w-4 h-4 animate-spin text-indigo-500" />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <h3 className="text-sm font-medium text-zinc-700 dark:text-zinc-300 border-b border-zinc-200 dark:border-zinc-700 pb-2 mt-6">
                  Communication
                </h3>
                
                {renderMeetingIds()}
                
                <div>
                  <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Notes
                  </label>
                  <textarea
                    rows={4}
                    value={modalState.formData.notes}
                    onChange={(e) => updateFormField('notes', e.target.value)}
                    className="w-full rounded-lg bg-white/50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 focus:border-indigo-500 dark:focus:border-indigo-400 px-3 py-2 text-sm outline-none transition text-zinc-800 dark:text-zinc-200 placeholder-zinc-500 resize-none"
                    placeholder="Important details..."
                  />
                </div>
              </div>
            </div>
          </form>

          {/* Footer */}
          <div className="flex items-center justify-between px-6 py-4 border-t border-white/20 dark:border-zinc-800">
            <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={modalState.showAddAnother}
                onChange={(e) => setModalState(prev => ({ ...prev, showAddAnother: e.target.checked }))}
                className="rounded border-zinc-300 dark:border-zinc-600 text-indigo-600 focus:ring-indigo-500"
              />
              Add another contact
            </label>
            
            <div className="flex gap-3">
              <button
                type="button"
                onClick={handleClose}
                className="px-4 py-2 text-sm rounded-lg hover:bg-white/30 dark:hover:bg-zinc-800/30 transition text-zinc-700 dark:text-zinc-300"
                disabled={modalState.isSubmitting || isCheckingDuplicates}
              >
                Cancel
              </button>
              <button
                type="submit"
                onClick={handleSubmit}
                disabled={modalState.isSubmitting || isCheckingDuplicates || !modalState.validation.isValid}
                className="flex items-center gap-2 px-4 py-2 bg-indigo-500/80 hover:bg-indigo-500 text-white text-sm font-medium rounded-lg shadow-md transition disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {(modalState.isSubmitting || isCheckingDuplicates) && <Loader2 className="w-4 h-4 animate-spin" />}
                {isCheckingDuplicates ? 'Checking for duplicates...' : 
                 modalState.isSubmitting ? 'Saving...' : 
                 modalState.mode === 'edit' ? 'Update Contact' : 'Create Contact'}
              </button>
            </div>
          </div>
        </div>
      </div>
      
      {/* Duplicate Detection Dialog */}
      {showDuplicateDialog && modalState.duplicateCheck && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center">
          <div className="fixed inset-0 bg-zinc-900/50 backdrop-blur-sm" />
          <div className="relative bg-white dark:bg-zinc-800 rounded-xl border border-zinc-200 dark:border-zinc-700 shadow-2xl max-w-md w-full mx-4 p-6">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-8 h-8 rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
                <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              </div>
              <h3 className="text-lg font-semibold text-zinc-800 dark:text-zinc-200">
                Possible Duplicate Detected
              </h3>
            </div>
            
            <div className="mb-4">
              <p className="text-sm text-zinc-600 dark:text-zinc-400 mb-3">
                {modalState.duplicateCheck.reasoning}
              </p>
              
              {modalState.duplicateCheck.possibleDuplicates.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                    Similar contacts found:
                  </p>
                  {modalState.duplicateCheck.possibleDuplicates.slice(0, 3).map((duplicate, index) => (
                    <div key={duplicate.id || index} className="p-3 bg-zinc-50 dark:bg-zinc-700/50 rounded-lg">
                      <div className="font-medium text-zinc-800 dark:text-zinc-200">
                        {duplicate.name}
                      </div>
                      <div className="text-sm text-zinc-600 dark:text-zinc-400">
                        {duplicate.email && <div>Email: {duplicate.email}</div>}
                        {duplicate.phone && <div>Phone: {duplicate.phone}</div>}
                        {duplicate.company && <div>Company: {duplicate.company}</div>}
                        <div className="text-xs text-indigo-600 dark:text-indigo-400 mt-1">
                          {duplicate.confidence}% match • {duplicate.matchingFields.join(', ')}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
            
            <div className="flex gap-3">
              <button
                onClick={() => handleDuplicateResolution('cancel')}
                className="flex-1 px-4 py-2 text-sm border border-zinc-300 dark:border-zinc-600 rounded-lg hover:bg-zinc-50 dark:hover:bg-zinc-700/50 transition text-zinc-700 dark:text-zinc-300"
              >
                Cancel
              </button>
              <button
                onClick={() => handleDuplicateResolution('create-separate')}
                className="flex-1 px-4 py-2 text-sm bg-amber-500 hover:bg-amber-600 text-white rounded-lg transition"
              >
                Create Anyway
              </button>
              <button
                onClick={() => handleDuplicateResolution('merge')}
                className="flex-1 px-4 py-2 text-sm bg-indigo-500 hover:bg-indigo-600 text-white rounded-lg transition disabled:opacity-50 disabled:cursor-not-allowed"
                disabled={!modalState.duplicateCheck?.possibleDuplicates.length}
              >
                Merge Contacts
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Merge Contact Dialog */}
      {showMergeDialog && selectedDuplicateForMerge && (
        <MergeContactDialog
          open={showMergeDialog}
          onOpenChange={setShowMergeDialog}
          duplicate={selectedDuplicateForMerge}
          currentForm={modalState.formData}
          onMergeComplete={handleMergeComplete}
        />
      )}
    </div>
  );
};

export default UnifiedAddContactModal;