/**
 * NWayMergeView — merge outcome handling
 *
 * `merge:execute-with-selections` answers with a ServiceResult envelope
 * (`{ success, data: { merged_entity_id, merge_history_id, ... } }`). The
 * view used to read `merged_entity_id` at the top level, so a merge that
 * succeeded in the database was reported as a failure and the view never
 * closed. These tests pin the envelope reading.
 *
 * @vitest-environment happy-dom
 */

import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { NWayMergeView } from '../../../../src/renderer/src/components/DuplicateManagement/NWayMergeView';

vi.mock('../../../../src/renderer/src/utils/logger', () => ({
  logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

const mockMergeApi = vi.hoisted(() => ({
  executeWithSelections: vi.fn(),
}));
vi.mock('../../../../src/renderer/src/ipc/clients', () => ({
  mergeDirectClient: mockMergeApi,
}));

const mockNotifications = vi.hoisted(() => ({
  showMergeSuccess: vi.fn(),
  showMergeError: vi.fn(),
}));
vi.mock('../../../../src/renderer/src/hooks/mergeOperations', () => ({
  useMergeNotifications: () => mockNotifications,
}));

const selections = {
  first_name: 'Alicia',
  last_name: 'Anderson',
  company_id: null,
  selected_email_ids: [],
  selected_phone_ids: [],
  selected_meeting_ids: [],
};

vi.mock(
  '../../../../src/renderer/src/components/DuplicateManagement/hooks/useMergeFieldSelection',
  () => ({
    useMergeFieldSelection: () => ({
      isLoading: false,
      error: null,
      candidates: [
        { entity_id: 'e-1' },
        { entity_id: 'e-2' },
        { entity_id: 'e-3' },
      ],
      representativeEntityId: 'e-1',
      firstNameOptions: [],
      lastNameOptions: [],
      companyOptions: [],
      emailOptions: [],
      phoneOptions: [],
      meetingOptions: [],
      selections,
      preview: null,
      isPreviewLoading: false,
      validationErrors: [],
      isValid: true,
      selectFirstName: vi.fn(),
      selectLastName: vi.fn(),
      selectCompany: vi.fn(),
      toggleEmail: vi.fn(),
      togglePhone: vi.fn(),
      toggleMeeting: vi.fn(),
      selectAllEmails: vi.fn(),
      selectNoEmails: vi.fn(),
      selectAllPhones: vi.fn(),
      selectNoPhones: vi.fn(),
      selectAllMeetings: vi.fn(),
      selectNoMeetings: vi.fn(),
    }),
  })
);

describe('NWayMergeView merge outcome', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const clickMerge = () =>
    fireEvent.click(screen.getByTestId('merge-execute-button'));

  it('sends the representative, the other candidates and the selections', async () => {
    mockMergeApi.executeWithSelections.mockResolvedValue({
      success: true,
      data: {
        success: true,
        merged_entity_id: 'e-1',
        merge_history_id: 'mh-1',
        deleted_entity_count: 2,
      },
    });
    render(<NWayMergeView duplicateGroupId="g-1" />);
    clickMerge();

    await waitFor(() =>
      expect(mockMergeApi.executeWithSelections).toHaveBeenCalledWith({
        duplicateGroupId: 'g-1',
        representativeEntityId: 'e-1',
        duplicateEntityIds: ['e-2', 'e-3'],
        fieldSelections: selections,
      })
    );
  });

  it('reads the merge outcome from the ServiceResult data and completes', async () => {
    mockMergeApi.executeWithSelections.mockResolvedValue({
      success: true,
      data: {
        success: true,
        merged_entity_id: 'e-1',
        merge_history_id: 'mh-1',
        deleted_entity_count: 2,
      },
    });
    const onMergeComplete = vi.fn();
    const onBack = vi.fn();
    render(
      <NWayMergeView
        duplicateGroupId="g-1"
        onMergeComplete={onMergeComplete}
        onBack={onBack}
      />
    );
    clickMerge();

    await waitFor(() => expect(onMergeComplete).toHaveBeenCalledWith('e-1'));
    expect(mockNotifications.showMergeSuccess).toHaveBeenCalledWith({
      mergeResult: { merge_history_id: 'mh-1', deleted_entity_count: 2 },
      onUndoNavigate: onBack,
    });
    expect(mockNotifications.showMergeError).not.toHaveBeenCalled();
  });

  it('reports the envelope error when the merge fails', async () => {
    mockMergeApi.executeWithSelections.mockResolvedValue({
      success: false,
      error: 'Representative not found',
    });
    const onMergeComplete = vi.fn();
    render(
      <NWayMergeView duplicateGroupId="g-1" onMergeComplete={onMergeComplete} />
    );
    clickMerge();

    await waitFor(() =>
      expect(mockNotifications.showMergeError).toHaveBeenCalledWith(
        'Representative not found'
      )
    );
    expect(onMergeComplete).not.toHaveBeenCalled();
    expect(mockNotifications.showMergeSuccess).not.toHaveBeenCalled();
  });

  it('reports the inner error when data lacks the merged ids', async () => {
    mockMergeApi.executeWithSelections.mockResolvedValue({
      success: true,
      data: { success: false, error: 'Nothing merged' },
    });
    const onMergeComplete = vi.fn();
    render(
      <NWayMergeView duplicateGroupId="g-1" onMergeComplete={onMergeComplete} />
    );
    clickMerge();

    await waitFor(() =>
      expect(mockNotifications.showMergeError).toHaveBeenCalledWith(
        'Nothing merged'
      )
    );
    expect(onMergeComplete).not.toHaveBeenCalled();
  });

  it('does not treat a top-level (unwrapped) id as success', async () => {
    mockMergeApi.executeWithSelections.mockResolvedValue({
      success: true,
      merged_entity_id: 'e-1',
      merge_history_id: 'mh-1',
    });
    const onMergeComplete = vi.fn();
    render(
      <NWayMergeView duplicateGroupId="g-1" onMergeComplete={onMergeComplete} />
    );
    clickMerge();

    await waitFor(() =>
      expect(mockNotifications.showMergeError).toHaveBeenCalledTimes(1)
    );
    expect(onMergeComplete).not.toHaveBeenCalled();
  });
});
