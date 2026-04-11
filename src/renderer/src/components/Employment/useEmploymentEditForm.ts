// SPDX-License-Identifier: EUPL-1.2
/**
 * useEmploymentEditForm - Custom hook for employment edit form state
 * Story 1.8: Record Employment History with Dates (AC #2)
 */
import { useState, useEffect, useCallback } from 'react';
import { useToast } from '../../hooks/app/useToast';
import { logger } from '../../utils/logger';
import { contactClient } from '../../ipc/clients';
import type { EmploymentData } from './EmploymentHistoryCard';

interface UseEmploymentEditFormProps {
  employment: EmploymentData;
  contactId: string;
  onSuccess: () => void;
  t: (key: string) => string;
}

interface EmploymentEditFormState {
  jobTitle: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  isSaving: boolean;
  error: string | null;
}

/**
 * Format ISO date string to YYYY-MM-DD for input[type="date"]
 */
function formatDateForInput(dateString: string): string {
  try {
    const date = new Date(dateString);
    return date.toISOString().split('T')[0];
  } catch {
    return '';
  }
}

export function useEmploymentEditForm({
  employment,
  contactId,
  onSuccess,
  t,
}: UseEmploymentEditFormProps) {
  const toast = useToast();

  // Form state
  const [state, setState] = useState<EmploymentEditFormState>({
    jobTitle: employment.position || '',
    startDate: employment.startDate
      ? formatDateForInput(employment.startDate)
      : '',
    endDate: employment.endDate ? formatDateForInput(employment.endDate) : '',
    isCurrent: employment.isCurrent,
    isSaving: false,
    error: null,
  });

  // Reset form when employment changes
  useEffect(() => {
    setState({
      jobTitle: employment.position || '',
      startDate: employment.startDate
        ? formatDateForInput(employment.startDate)
        : '',
      endDate: employment.endDate ? formatDateForInput(employment.endDate) : '',
      isCurrent: employment.isCurrent,
      isSaving: false,
      error: null,
    });
  }, [employment]);

  const setJobTitle = useCallback((value: string) => {
    setState((prev) => ({ ...prev, jobTitle: value }));
  }, []);

  const setStartDate = useCallback((value: string) => {
    setState((prev) => ({ ...prev, startDate: value, error: null }));
  }, []);

  /**
   * Handle end date change
   * AC #3: When end_date is set, auto-uncheck isCurrent
   */
  const setEndDate = useCallback((value: string) => {
    setState((prev) => ({
      ...prev,
      endDate: value,
      isCurrent: value ? false : prev.isCurrent,
      error: null,
    }));
  }, []);

  /**
   * Handle isCurrent change
   * When checked, clear end_date
   */
  const setIsCurrent = useCallback((checked: boolean) => {
    setState((prev) => ({
      ...prev,
      isCurrent: checked,
      endDate: checked ? '' : prev.endDate,
      error: null,
    }));
  }, []);

  /**
   * Validate date range
   */
  const validateDates = useCallback((): boolean => {
    if (state.startDate && state.endDate) {
      const start = new Date(state.startDate);
      const end = new Date(state.endDate);
      if (end < start) {
        setState((prev) => ({
          ...prev,
          error:
            t('contacts.invalidDateRange') ||
            'End date must be after start date',
        }));
        return false;
      }
    }
    return true;
  }, [state.startDate, state.endDate, t]);

  /**
   * Handle save
   */
  const handleSave = useCallback(async () => {
    if (!validateDates()) {
      return;
    }

    setState((prev) => ({ ...prev, isSaving: true, error: null }));

    try {
      logger.debug('Updating employment', {
        contactId,
        relationId: employment.relationId,
        jobTitle: state.jobTitle,
        startDate: state.startDate,
        endDate: state.isCurrent ? undefined : state.endDate,
        isCurrent: state.isCurrent,
      });

      const result = await contactClient.updateEmployment({
        contactId,
        relationId: employment.relationId,
        jobTitle: state.jobTitle || undefined,
        startDate: state.startDate || undefined,
        endDate: state.isCurrent ? undefined : state.endDate || undefined,
        isCurrent: state.isCurrent,
      });

      if (!result.success) {
        throw new Error(result.error || 'Failed to update employment');
      }

      toast.success(t('contacts.employmentUpdated') || 'Employment updated');
      onSuccess();
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to update employment';
      logger.error('Failed to update employment', { error: message });
      setState((prev) => ({ ...prev, error: message }));
      toast.error(message);
    } finally {
      setState((prev) => ({ ...prev, isSaving: false }));
    }
  }, [
    validateDates,
    contactId,
    employment.relationId,
    state,
    t,
    toast,
    onSuccess,
  ]);

  return {
    ...state,
    setJobTitle,
    setStartDate,
    setEndDate,
    setIsCurrent,
    handleSave,
  };
}
