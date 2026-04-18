// SPDX-License-Identifier: EUPL-1.2
/**
 * Hook for managing N-way merge field selection state
 *
 * Handles:
 * - Fetching merge candidates from backend
 * - Single-selection for identity fields (first_name, last_name, company)
 * - Multi-selection for relation fields (emails, phones)
 * - Real-time preview updates
 * - Validation state
 */
import { useState, useCallback, useEffect, useMemo } from 'react';
import { mergeDirectClient } from '../../../ipc/clients';
import type {
  MergeCandidate,
  FieldOption,
  RelationOption,
  MergeFieldSelections,
  MergePreview,
  ValidationError,
  GetMergeCandidatesResponse,
} from '../../../../../../specs/004-merge-field-selection/contracts/merge-field-selection.contract';

interface UseMergeFieldSelectionProps {
  duplicateGroupId: string;
}

interface UseMergeFieldSelectionReturn {
  // Loading/error states
  isLoading: boolean;
  error: string | null;

  // Candidates data
  candidates: MergeCandidate[];
  representativeEntityId: string | null;

  // Field options
  firstNameOptions: FieldOption[];
  lastNameOptions: FieldOption[];
  companyOptions: FieldOption[];
  emailOptions: RelationOption[];
  phoneOptions: RelationOption[];
  meetingOptions: RelationOption[];

  // Current selections
  selections: MergeFieldSelections;

  // Preview
  preview: MergePreview | null;
  isPreviewLoading: boolean;

  // Validation
  validationErrors: ValidationError[];
  isValid: boolean;

  // Actions
  selectFirstName: (value: string | null) => void;
  selectLastName: (value: string | null) => void;
  selectCompany: (companyId: string | null) => void;
  toggleEmail: (emailId: string) => void;
  togglePhone: (phoneId: string) => void;
  toggleMeeting: (meetingId: string) => void;
  selectAllEmails: () => void;
  selectNoEmails: () => void;
  selectAllPhones: () => void;
  selectNoPhones: () => void;
  selectAllMeetings: () => void;
  selectNoMeetings: () => void;
  refresh: () => Promise<void>;
}

const INITIAL_SELECTIONS: MergeFieldSelections = {
  first_name: null,
  last_name: null,
  company_id: null,
  selected_email_ids: [],
  selected_phone_ids: [],
  selected_meeting_ids: [],
};

export function useMergeFieldSelection({
  duplicateGroupId,
}: UseMergeFieldSelectionProps): UseMergeFieldSelectionReturn {
  // Loading and error states
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Candidates data from backend
  const [candidates, setCandidates] = useState<MergeCandidate[]>([]);
  const [representativeEntityId, setRepresentativeEntityId] = useState<
    string | null
  >(null);

  // Field options
  const [firstNameOptions, setFirstNameOptions] = useState<FieldOption[]>([]);
  const [lastNameOptions, setLastNameOptions] = useState<FieldOption[]>([]);
  const [companyOptions, setCompanyOptions] = useState<FieldOption[]>([]);
  const [emailOptions, setEmailOptions] = useState<RelationOption[]>([]);
  const [phoneOptions, setPhoneOptions] = useState<RelationOption[]>([]);
  const [meetingOptions, setMeetingOptions] = useState<RelationOption[]>([]);

  // User selections
  const [selections, setSelections] =
    useState<MergeFieldSelections>(INITIAL_SELECTIONS);

  // Preview state
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);

  // Validation
  const [validationErrors, setValidationErrors] = useState<ValidationError[]>(
    []
  );

  // Fetch candidates from backend
  const fetchCandidates = useCallback(async () => {
    if (!duplicateGroupId) return;

    setIsLoading(true);
    setError(null);

    try {
      const response: GetMergeCandidatesResponse =
        (await mergeDirectClient.getCandidates(duplicateGroupId)) as any;

      if (!response.success || !response.data) {
        setError(response.error || 'Failed to fetch merge candidates');
        return;
      }

      const { data } = response;
      setCandidates(data.candidates);
      setRepresentativeEntityId(data.representative_entity_id);
      setFirstNameOptions(data.first_name_options);
      setLastNameOptions(data.last_name_options);
      setCompanyOptions(data.company_options);
      setEmailOptions(data.email_options);
      setPhoneOptions(data.phone_options);
      setMeetingOptions(data.meeting_options || []);

      // Apply auto-selections
      if (data.auto_selections) {
        setSelections((prev) => ({
          ...prev,
          first_name: data.auto_selections.first_name ?? prev.first_name,
          last_name: data.auto_selections.last_name ?? prev.last_name,
          company_id: data.auto_selections.company_id ?? prev.company_id,
          selected_email_ids:
            data.auto_selections.selected_email_ids ?? prev.selected_email_ids,
          selected_phone_ids:
            data.auto_selections.selected_phone_ids ?? prev.selected_phone_ids,
          selected_meeting_ids:
            data.auto_selections.selected_meeting_ids ??
            prev.selected_meeting_ids,
        }));
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to fetch merge candidates'
      );
    } finally {
      setIsLoading(false);
    }
  }, [duplicateGroupId]);

  // Initial fetch
  useEffect(() => {
    fetchCandidates();
  }, [fetchCandidates]);

  // Update preview when selections change
  useEffect(() => {
    const updatePreview = async () => {
      if (
        !duplicateGroupId ||
        !selections.first_name ||
        !selections.last_name
      ) {
        setPreview(null);
        return;
      }

      setIsPreviewLoading(true);
      try {
        const response: any = await mergeDirectClient.previewWithSelections({
          duplicateGroupId,
          fieldSelections: selections,
        });

        if (response.success && response.data) {
          setPreview(response.data);
          setValidationErrors([]);
        } else if (response.validation_errors) {
          setValidationErrors(response.validation_errors);
        }
      } catch {
        // Silent fail for preview - not critical
      } finally {
        setIsPreviewLoading(false);
      }
    };

    const debounceTimer = setTimeout(updatePreview, 150);
    return () => clearTimeout(debounceTimer);
  }, [duplicateGroupId, selections]);

  // Validate selections
  const isValid = useMemo(() => {
    return (
      selections.first_name !== null &&
      selections.first_name.trim() !== '' &&
      selections.last_name !== null &&
      selections.last_name.trim() !== '' &&
      validationErrors.length === 0
    );
  }, [selections.first_name, selections.last_name, validationErrors]);

  // Selection actions
  const selectFirstName = useCallback((value: string | null) => {
    setSelections((prev) => ({ ...prev, first_name: value }));
  }, []);

  const selectLastName = useCallback((value: string | null) => {
    setSelections((prev) => ({ ...prev, last_name: value }));
  }, []);

  const selectCompany = useCallback((companyId: string | null) => {
    setSelections((prev) => ({ ...prev, company_id: companyId }));
  }, []);

  const toggleEmail = useCallback((emailId: string) => {
    setSelections((prev) => {
      const isSelected = prev.selected_email_ids.includes(emailId);
      return {
        ...prev,
        selected_email_ids: isSelected
          ? prev.selected_email_ids.filter((id) => id !== emailId)
          : [...prev.selected_email_ids, emailId],
      };
    });
  }, []);

  const togglePhone = useCallback((phoneId: string) => {
    setSelections((prev) => {
      const isSelected = prev.selected_phone_ids.includes(phoneId);
      return {
        ...prev,
        selected_phone_ids: isSelected
          ? prev.selected_phone_ids.filter((id) => id !== phoneId)
          : [...prev.selected_phone_ids, phoneId],
      };
    });
  }, []);

  const selectAllEmails = useCallback(() => {
    setSelections((prev) => ({
      ...prev,
      selected_email_ids: emailOptions.map((e) => e.entity_id),
    }));
  }, [emailOptions]);

  const selectNoEmails = useCallback(() => {
    setSelections((prev) => ({ ...prev, selected_email_ids: [] }));
  }, []);

  const selectAllPhones = useCallback(() => {
    setSelections((prev) => ({
      ...prev,
      selected_phone_ids: phoneOptions.map((p) => p.entity_id),
    }));
  }, [phoneOptions]);

  const selectNoPhones = useCallback(() => {
    setSelections((prev) => ({ ...prev, selected_phone_ids: [] }));
  }, []);

  const toggleMeeting = useCallback((meetingId: string) => {
    setSelections((prev) => {
      const isSelected = prev.selected_meeting_ids.includes(meetingId);
      return {
        ...prev,
        selected_meeting_ids: isSelected
          ? prev.selected_meeting_ids.filter((id) => id !== meetingId)
          : [...prev.selected_meeting_ids, meetingId],
      };
    });
  }, []);

  const selectAllMeetings = useCallback(() => {
    setSelections((prev) => ({
      ...prev,
      selected_meeting_ids: meetingOptions.map((m) => m.entity_id),
    }));
  }, [meetingOptions]);

  const selectNoMeetings = useCallback(() => {
    setSelections((prev) => ({ ...prev, selected_meeting_ids: [] }));
  }, []);

  return {
    isLoading,
    error,
    candidates,
    representativeEntityId,
    firstNameOptions,
    lastNameOptions,
    companyOptions,
    emailOptions,
    phoneOptions,
    meetingOptions,
    selections,
    preview,
    isPreviewLoading,
    validationErrors,
    isValid,
    selectFirstName,
    selectLastName,
    selectCompany,
    toggleEmail,
    togglePhone,
    toggleMeeting,
    selectAllEmails,
    selectNoEmails,
    selectAllPhones,
    selectNoPhones,
    selectAllMeetings,
    selectNoMeetings,
    refresh: fetchCandidates,
  };
}
