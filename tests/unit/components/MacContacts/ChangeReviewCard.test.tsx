// @vitest-environment happy-dom
// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ChangeReviewCard } from '../../../../src/renderer/src/components/MacContacts/ChangeReviewCard';

describe('ChangeReviewCard', () => {
  const mockAccept = vi.fn();
  const mockIgnore = vi.fn();

  const defaultChange = {
    id: 'change-1',
    contactId: 'entity-1',
    contactName: 'John Doe',
    changeType: 'field_update' as const,
    fieldDiffs: [
      {
        fieldName: 'family_name',
        oldValue: 'Doe',
        newValue: 'Smith',
        isCompanyChange: false,
      },
    ],
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should render contact name', () => {
    render(
      <ChangeReviewCard
        change={defaultChange}
        onAccept={mockAccept}
        onIgnore={mockIgnore}
      />
    );

    expect(screen.getByText('John Doe')).toBeTruthy();
  });

  it('should render field diffs', () => {
    render(
      <ChangeReviewCard
        change={defaultChange}
        onAccept={mockAccept}
        onIgnore={mockIgnore}
      />
    );

    expect(screen.getByText('Doe')).toBeTruthy();
    expect(screen.getByText('Smith')).toBeTruthy();
  });

  it('should call onAccept when accept button clicked', () => {
    render(
      <ChangeReviewCard
        change={defaultChange}
        onAccept={mockAccept}
        onIgnore={mockIgnore}
      />
    );

    const acceptBtn = screen.getByRole('button', {
      name: /accept/i,
    });
    fireEvent.click(acceptBtn);

    expect(mockAccept).toHaveBeenCalledWith('change-1');
  });

  it('should call onIgnore when ignore button clicked', () => {
    render(
      <ChangeReviewCard
        change={defaultChange}
        onAccept={mockAccept}
        onIgnore={mockIgnore}
      />
    );

    const ignoreBtn = screen.getByRole('button', {
      name: /ignore/i,
    });
    fireEvent.click(ignoreBtn);

    expect(mockIgnore).toHaveBeenCalledWith('change-1');
  });

  it('should render company change highlight for company changes', () => {
    const companyChange = {
      ...defaultChange,
      changeType: 'company_change' as const,
      fieldDiffs: [
        {
          fieldName: 'organization_name',
          oldValue: 'Old Corp',
          newValue: 'New Corp',
          isCompanyChange: true,
        },
      ],
    };

    render(
      <ChangeReviewCard
        change={companyChange}
        onAccept={mockAccept}
        onIgnore={mockIgnore}
      />
    );

    expect(screen.getByTestId('company-change-highlight')).toBeTruthy();
    expect(screen.getByText('Old Corp')).toBeTruthy();
    expect(screen.getByText('New Corp')).toBeTruthy();
  });

  it('should render change type badge', () => {
    render(
      <ChangeReviewCard
        change={defaultChange}
        onAccept={mockAccept}
        onIgnore={mockIgnore}
      />
    );

    // The badge should show the translated change type
    expect(screen.getByText('Field Update')).toBeTruthy();
  });
});
