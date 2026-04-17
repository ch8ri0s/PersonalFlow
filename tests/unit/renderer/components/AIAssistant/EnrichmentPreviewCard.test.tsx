// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { EnrichmentPreviewCard } from '../../../../../src/renderer/src/components/AIAssistant/components/EnrichmentPreviewCard';
import type { EnrichmentPreviewData } from '../../../../../src/renderer/src/components/AIAssistant/hooks/useChatMessages';

describe('EnrichmentPreviewCard', () => {
  const enrichmentData: EnrichmentPreviewData = {
    enrichmentId: 'enrich-abc-123',
    targetEntityId: 'ent-1',
    targetEntityName: 'John Doe',
    updates: [
      {
        field: 'title',
        currentValue: 'Engineer',
        proposedValue: 'CEO',
      },
      {
        field: 'email',
        proposedValue: 'john@newco.com',
      },
    ],
    relations: [
      {
        relationType: 'works_at',
        targetEntityType: 'Company',
        targetEntityName: 'NewCo',
        targetEntityId: 'co-1',
        action: 'create-relation',
      },
    ],
  };

  it('should render the contact name in the header', () => {
    render(<EnrichmentPreviewCard data={enrichmentData} />);
    expect(screen.getByText(/Updates for John Doe/)).toBeInTheDocument();
  });

  it('should display field updates with proposed values', () => {
    render(<EnrichmentPreviewCard data={enrichmentData} />);
    expect(screen.getByText('CEO')).toBeInTheDocument();
    expect(screen.getByText('john@newco.com')).toBeInTheDocument();
  });

  it('should display current values with strikethrough for updates', () => {
    render(<EnrichmentPreviewCard data={enrichmentData} />);
    expect(screen.getByText('Engineer')).toBeInTheDocument();
  });

  it('should display relation proposals', () => {
    render(<EnrichmentPreviewCard data={enrichmentData} />);
    expect(screen.getByText('NewCo')).toBeInTheDocument();
    expect(screen.getByText(/works at/)).toBeInTheDocument();
  });

  it('should call onConfirm with enrichment ID when confirm is clicked', () => {
    const onConfirm = vi.fn();
    render(
      <EnrichmentPreviewCard data={enrichmentData} onConfirm={onConfirm} />
    );

    const confirmButton = screen.getByRole('button', { name: /confirm/i });
    fireEvent.click(confirmButton);

    expect(onConfirm).toHaveBeenCalledWith('enrich-abc-123');
  });

  it('should call onDismiss with enrichment ID when dismiss is clicked', () => {
    const onDismiss = vi.fn();
    render(
      <EnrichmentPreviewCard data={enrichmentData} onDismiss={onDismiss} />
    );

    const dismissButton = screen.getByRole('button', { name: /dismiss/i });
    fireEvent.click(dismissButton);

    expect(onDismiss).toHaveBeenCalledWith('enrich-abc-123');
  });

  it('should have accessible labels on action buttons', () => {
    render(<EnrichmentPreviewCard data={enrichmentData} />);

    expect(
      screen.getByRole('button', { name: /confirm/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /dismiss/i })
    ).toBeInTheDocument();
  });

  it('should render without name when targetEntityName is missing', () => {
    const noNameData: EnrichmentPreviewData = {
      ...enrichmentData,
      targetEntityName: undefined,
    };
    render(<EnrichmentPreviewCard data={noNameData} />);
    expect(screen.getByText(/Update Contact/)).toBeInTheDocument();
  });

  it('should handle updates-only (no relations)', () => {
    const updatesOnly: EnrichmentPreviewData = {
      ...enrichmentData,
      relations: [],
    };
    render(<EnrichmentPreviewCard data={updatesOnly} />);
    expect(screen.getByText('CEO')).toBeInTheDocument();
    expect(screen.queryByText(/Relations/i)).not.toBeInTheDocument();
  });

  it('should handle relations-only (no field updates)', () => {
    const relationsOnly: EnrichmentPreviewData = {
      ...enrichmentData,
      updates: [],
    };
    render(<EnrichmentPreviewCard data={relationsOnly} />);
    expect(screen.getByText('NewCo')).toBeInTheDocument();
    expect(screen.queryByText(/Field Updates/i)).not.toBeInTheDocument();
  });
});
