// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
/**
 * Tests for ConflictResolutionDialog (Story 9.3, AC4, AC7)
 * Tests field-by-field conflict resolution UI, radio buttons, manual edit,
 * apply-to-all, confirmation flow, and accessibility attributes.
 */
import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ConflictResolutionDialog } from '../../../../src/renderer/src/components/settings/panels/ConflictResolutionDialog';
import { useUIStore } from '../../../../src/renderer/src/stores/uiStore';

const SYNC_STATE_ID = 'a0000000-0000-4000-a000-000000000001';

const makeConflicts = () => [
  {
    fieldName: 'first_name',
    localValue: 'Jon',
    appleValue: 'Jonathan',
    localModifiedAt: '2026-03-01T10:00:00Z',
    appleModifiedAt: '2026-03-02T14:00:00Z',
  },
  {
    fieldName: 'last_name',
    localValue: 'Doe',
    appleValue: 'Doh',
    localModifiedAt: '2026-02-20T08:00:00Z',
    appleModifiedAt: '2026-03-05T12:00:00Z',
  },
  {
    fieldName: 'email',
    localValue: 'jon@example.com',
    appleValue: 'jonathan@example.com',
    localModifiedAt: '2026-01-15T09:00:00Z',
    appleModifiedAt: '2026-03-06T16:00:00Z',
  },
];

const defaultProps = () => ({
  syncStateId: SYNC_STATE_ID,
  contactName: 'Jon Doe',
  conflicts: makeConflicts(),
  onResolve: vi.fn(),
  onCancel: vi.fn(),
});

describe('ConflictResolutionDialog', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // 1. Renders dialog with conflict fields
  it('should render a row for each conflict field', () => {
    const props = defaultProps();
    render(<ConflictResolutionDialog {...props} />);

    // Each conflict row shows local and apple values
    expect(screen.getByText('Jon')).toBeInTheDocument();
    expect(screen.getByText('Jonathan')).toBeInTheDocument();
    expect(screen.getByText('Doe')).toBeInTheDocument();
    expect(screen.getByText('Doh')).toBeInTheDocument();
    expect(screen.getByText('jon@example.com')).toBeInTheDocument();
    expect(screen.getByText('jonathan@example.com')).toBeInTheDocument();

    // Field labels from i18n (first_name -> "First Name", last_name -> "Last Name")
    expect(screen.getByText('First Name')).toBeInTheDocument();
    expect(screen.getByText('Last Name')).toBeInTheDocument();
  });

  // 2. Shows contact name and conflict count in subtitle
  it('should display contact name and conflict count in subtitle', () => {
    const props = defaultProps();
    render(<ConflictResolutionDialog {...props} />);

    // en.json subtitle template: "{{count}} conflicts found for {{name}}"
    expect(
      screen.getByText('3 conflicts found for Jon Doe')
    ).toBeInTheDocument();
  });

  // 3. Radio buttons default to 'prefer_local'
  it('should default all radio buttons to prefer_local', () => {
    const props = defaultProps();
    render(<ConflictResolutionDialog {...props} />);

    const radios = screen.getAllByRole('radio');
    // 3 fields x 3 options = 9 radios
    expect(radios).toHaveLength(9);

    // Every first radio in each group (prefer_local) should be checked
    const checkedRadios = radios.filter((r) => (r as HTMLInputElement).checked);
    expect(checkedRadios).toHaveLength(3);

    // Verify they are the "keep local" radios (indices 0, 3, 6)
    for (const idx of [0, 3, 6]) {
      expect((radios[idx] as HTMLInputElement).checked).toBe(true);
    }
  });

  // 4. Changing radio to 'prefer_apple' updates state
  it('should allow selecting prefer_apple strategy', () => {
    const props = defaultProps();
    render(<ConflictResolutionDialog {...props} />);

    const radios = screen.getAllByRole('radio');
    // Second radio in first group = prefer_apple for first_name (index 1)
    fireEvent.click(radios[1]);

    expect((radios[1] as HTMLInputElement).checked).toBe(true);
    expect((radios[0] as HTMLInputElement).checked).toBe(false);
  });

  // 5. Selecting 'manual' shows text input
  it('should show text input when manual strategy is selected', () => {
    const props = defaultProps();
    render(<ConflictResolutionDialog {...props} />);

    // No text inputs initially (only radios)
    expect(screen.queryByPlaceholderText('Enter value\u2026')).toBeNull();

    // Select manual (3rd radio in first group = index 2)
    const radios = screen.getAllByRole('radio');
    fireEvent.click(radios[2]);

    // Now a text input should appear
    const textInput = screen.getByPlaceholderText('Enter value\u2026');
    expect(textInput).toBeInTheDocument();
  });

  // 6. Manual value input works
  it('should update manual value when typing in the text input', () => {
    const props = defaultProps();
    render(<ConflictResolutionDialog {...props} />);

    // Select manual for first field
    const radios = screen.getAllByRole('radio');
    fireEvent.click(radios[2]);

    const textInput = screen.getByPlaceholderText('Enter value\u2026');
    fireEvent.change(textInput, { target: { value: 'Johnny' } });

    expect((textInput as HTMLInputElement).value).toBe('Johnny');
  });

  // 7. "Apply to All Local" sets all fields to prefer_local
  it('should set all fields to prefer_local when Apply to All Local is clicked', () => {
    const props = defaultProps();
    render(<ConflictResolutionDialog {...props} />);

    // First change some to prefer_apple
    const radios = screen.getAllByRole('radio');
    fireEvent.click(radios[1]); // first_name -> prefer_apple
    fireEvent.click(radios[4]); // last_name -> prefer_apple

    // Click "All -> PersonalFLOW"
    const applyAllLocalBtn = screen.getByText(/All .* PersonalFLOW/);
    fireEvent.click(applyAllLocalBtn);

    // All prefer_local radios should now be checked
    const updatedRadios = screen.getAllByRole('radio');
    for (const idx of [0, 3, 6]) {
      expect((updatedRadios[idx] as HTMLInputElement).checked).toBe(true);
    }
  });

  // 8. "Apply to All Apple" sets all fields to prefer_apple
  it('should set all fields to prefer_apple when Apply to All Apple is clicked', () => {
    const props = defaultProps();
    render(<ConflictResolutionDialog {...props} />);

    // Click "All -> Apple"
    const applyAllAppleBtn = screen.getByText(/All .* Apple/);
    fireEvent.click(applyAllAppleBtn);

    // All prefer_apple radios should be checked (indices 1, 4, 7)
    const radios = screen.getAllByRole('radio');
    for (const idx of [1, 4, 7]) {
      expect((radios[idx] as HTMLInputElement).checked).toBe(true);
    }
  });

  // 9. First Apply click shows confirmation summary
  it('should show confirmation summary on first Apply click', () => {
    const props = defaultProps();
    render(<ConflictResolutionDialog {...props} />);

    // Confirmation should not be visible initially
    expect(screen.queryByText(/conflict\(s\) will be resolved/)).toBeNull();

    // Click Apply Resolutions
    const applyBtn = screen.getByText('Apply Resolutions');
    fireEvent.click(applyBtn);

    // Confirmation summary should now be visible
    expect(
      screen.getByText(/3 conflict\(s\) will be resolved/)
    ).toBeInTheDocument();

    // onResolve should NOT have been called yet
    expect(props.onResolve).not.toHaveBeenCalled();
  });

  // 10. Second Apply click calls onResolve with correct resolutions
  it('should call onResolve with correct resolutions on second Apply click', () => {
    const props = defaultProps();
    render(<ConflictResolutionDialog {...props} />);

    // Change first_name to prefer_apple
    const radios = screen.getAllByRole('radio');
    fireEvent.click(radios[1]); // first_name -> prefer_apple

    // Select manual for email and type a value
    fireEvent.click(radios[8]); // email -> manual (3rd field, 3rd option)
    const textInput = screen.getByPlaceholderText('Enter value\u2026');
    fireEvent.change(textInput, { target: { value: 'jon.doe@example.com' } });

    // First click - shows confirmation
    const applyBtn = screen.getByText('Apply Resolutions');
    fireEvent.click(applyBtn);

    // Second click - button text changes to "Confirm & Apply"
    const confirmBtn = screen.getByText('Confirm & Apply');
    fireEvent.click(confirmBtn);

    expect(props.onResolve).toHaveBeenCalledTimes(1);

    const resolutions = props.onResolve.mock.calls[0][0];
    expect(resolutions).toHaveLength(3);

    const byField = Object.fromEntries(
      resolutions.map((r: { fieldName: string }) => [r.fieldName, r])
    );

    expect(byField['first_name']).toEqual({
      fieldName: 'first_name',
      strategy: 'prefer_apple',
      manualValue: undefined,
    });
    expect(byField['last_name']).toEqual({
      fieldName: 'last_name',
      strategy: 'prefer_local',
      manualValue: undefined,
    });
    expect(byField['email']).toEqual({
      fieldName: 'email',
      strategy: 'manual',
      manualValue: 'jon.doe@example.com',
    });
  });

  // 11. Cancel button calls onCancel
  it('should call onCancel when cancel button is clicked', () => {
    const props = defaultProps();
    render(<ConflictResolutionDialog {...props} />);

    const cancelBtn = screen.getByText('Cancel');
    fireEvent.click(cancelBtn);

    expect(props.onCancel).toHaveBeenCalledTimes(1);
  });

  // 12. Dialog has proper ARIA attributes
  it('should have proper ARIA attributes for accessibility', () => {
    const props = defaultProps();
    render(<ConflictResolutionDialog {...props} />);

    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute('aria-labelledby', 'conflict-dialog-title');
    expect(dialog).toHaveAttribute(
      'aria-describedby',
      'conflict-dialog-description'
    );

    // Title element exists and is an h2
    const title = document.getElementById('conflict-dialog-title');
    expect(title).toBeInTheDocument();
    expect(title!.tagName).toBe('H2');
    expect(title).toHaveTextContent('Resolve Sync Conflicts');

    // Description element exists with sr-only class
    const description = document.getElementById('conflict-dialog-description');
    expect(description).toBeInTheDocument();
    expect(description!.classList.contains('sr-only')).toBe(true);
  });

  // Edge case: Apply to All clears manual text inputs
  it('should clear manual text inputs when Apply to All is used', () => {
    const props = defaultProps();
    render(<ConflictResolutionDialog {...props} />);

    // Select manual for first_name and type a value
    const radios = screen.getAllByRole('radio');
    fireEvent.click(radios[2]); // first_name -> manual

    const textInput = screen.getByPlaceholderText('Enter value\u2026');
    fireEvent.change(textInput, { target: { value: 'Custom' } });

    // Apply to All Apple
    const applyAllAppleBtn = screen.getByText(/All .* Apple/);
    fireEvent.click(applyAllAppleBtn);

    // Manual text input should be gone (no manual strategy selected)
    expect(screen.queryByPlaceholderText('Enter value\u2026')).toBeNull();
  });

  // Edge case: empty local value shows em dash
  it('should display em dash for empty field values', () => {
    const props = defaultProps();
    props.conflicts = [
      {
        fieldName: 'phone',
        localValue: '',
        appleValue: '+1-555-0100',
        localModifiedAt: '2026-03-01T10:00:00Z',
        appleModifiedAt: '2026-03-02T14:00:00Z',
      },
    ];
    render(<ConflictResolutionDialog {...props} />);

    // Empty value renders as em dash
    expect(screen.getByText('\u2014')).toBeInTheDocument();
    expect(screen.getByText('+1-555-0100')).toBeInTheDocument();
  });

  // Edge case: Apply button text toggles between apply and confirmApply
  it('should change Apply button text after first click', () => {
    const props = defaultProps();
    render(<ConflictResolutionDialog {...props} />);

    // Initially shows "Apply Resolutions"
    expect(screen.getByText('Apply Resolutions')).toBeInTheDocument();
    expect(screen.queryByText('Confirm & Apply')).toBeNull();

    // Click apply
    fireEvent.click(screen.getByText('Apply Resolutions'));

    // Now shows "Confirm & Apply"
    expect(screen.getByText('Confirm & Apply')).toBeInTheDocument();
    expect(screen.queryByText('Apply Resolutions')).toBeNull();
  });

  // Story 86.2: always open while mounted, so it counts as one modal
  it('counts as an open modal while mounted and releases on unmount', () => {
    useUIStore.setState({ modalCount: 0, layerCount: 0 });

    const { rerender, unmount } = render(
      <ConflictResolutionDialog {...defaultProps()} />
    );
    expect(useUIStore.getState().modalCount).toBe(1);

    // Re-renders never double-count
    rerender(<ConflictResolutionDialog {...defaultProps()} />);
    expect(useUIStore.getState().modalCount).toBe(1);

    unmount();
    expect(useUIStore.getState().modalCount).toBe(0);
  });
});
