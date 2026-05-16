// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ExtractionPreviewCard } from '../../../../../src/renderer/src/components/AIAssistant/components/ExtractionPreviewCard';
import type { PreviewCardData } from '../../../../../src/renderer/src/components/AIAssistant/hooks/useChatMessages';

describe('ExtractionPreviewCard', () => {
  const createData: PreviewCardData = {
    action: 'create',
    fields: {
      firstName: 'John',
      lastName: 'Doe',
      title: 'Engineer',
      company: 'Acme Corp',
      email: 'john@acme.com',
      phone: '555-1234',
    },
    suggestionId: 'suggestion-abc-123',
  };

  const linkData: PreviewCardData = {
    action: 'link',
    fields: {
      firstName: 'Jane',
      lastName: 'Smith',
    },
    existingEntityId: 'entity-xyz-789',
    suggestionId: 'suggestion-def-456',
  };

  it('should render create title for create action', () => {
    render(<ExtractionPreviewCard data={createData} />);
    expect(screen.getByText(/create new contact/i)).toBeInTheDocument();
  });

  it('should render link title for link action', () => {
    render(<ExtractionPreviewCard data={linkData} />);
    expect(screen.getByText(/link to existing contact/i)).toBeInTheDocument();
  });

  it('should display extracted name', () => {
    render(<ExtractionPreviewCard data={createData} />);
    expect(screen.getByText('John Doe')).toBeInTheDocument();
  });

  it('should display extracted fields', () => {
    render(<ExtractionPreviewCard data={createData} />);
    expect(screen.getByText('Engineer')).toBeInTheDocument();
    expect(screen.getByText('Acme Corp')).toBeInTheDocument();
    expect(screen.getByText('john@acme.com')).toBeInTheDocument();
    expect(screen.getByText('555-1234')).toBeInTheDocument();
  });

  it('should not render missing fields', () => {
    const partialData: PreviewCardData = {
      action: 'create',
      fields: { firstName: 'Alice' },
      suggestionId: 'suggestion-ghi-789',
    };
    render(<ExtractionPreviewCard data={partialData} />);
    expect(screen.getByText('Alice')).toBeInTheDocument();
    // Title, company, email, phone values should not be rendered (only partial fields provided)
    expect(screen.queryByText('Engineer')).not.toBeInTheDocument();
    expect(screen.queryByText('Acme Corp')).not.toBeInTheDocument();
    expect(screen.queryByText('john@acme.com')).not.toBeInTheDocument();
    expect(screen.queryByText('555-1234')).not.toBeInTheDocument();
  });

  it('should call onConfirm with suggestion ID when confirm is clicked', () => {
    const onConfirm = vi.fn();
    render(<ExtractionPreviewCard data={createData} onConfirm={onConfirm} />);

    const confirmButton = screen.getByRole('button', {
      name: /confirm/i,
    });
    fireEvent.click(confirmButton);

    expect(onConfirm).toHaveBeenCalledWith('suggestion-abc-123');
  });

  it('should call onDismiss with suggestion ID when dismiss is clicked', () => {
    const onDismiss = vi.fn();
    render(<ExtractionPreviewCard data={createData} onDismiss={onDismiss} />);

    const dismissButton = screen.getByRole('button', {
      name: /dismiss/i,
    });
    fireEvent.click(dismissButton);

    expect(onDismiss).toHaveBeenCalledWith('suggestion-abc-123');
  });

  it('should have accessible labels on action buttons', () => {
    render(<ExtractionPreviewCard data={createData} />);

    expect(
      screen.getByRole('button', { name: /confirm/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /dismiss/i })
    ).toBeInTheDocument();
  });

  it('should not call onConfirm when no suggestionId', () => {
    const onConfirm = vi.fn();
    const noIdData: PreviewCardData = {
      action: 'create',
      fields: { firstName: 'Test' },
    };
    render(<ExtractionPreviewCard data={noIdData} onConfirm={onConfirm} />);

    const confirmButton = screen.getByRole('button', {
      name: /confirm/i,
    });
    fireEvent.click(confirmButton);

    expect(onConfirm).not.toHaveBeenCalled();
  });
});
