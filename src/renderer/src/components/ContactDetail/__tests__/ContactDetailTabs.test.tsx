import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ContactDetailTabs } from '../ContactDetailTabs';

describe('ContactDetailTabs', () => {
  const mockOnTabChange = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should render all tab options', () => {
    render(
      <ContactDetailTabs activeTab="details" onTabChange={mockOnTabChange} />
    );

    expect(screen.getByText('Details')).toBeInTheDocument();
    expect(screen.getByText('Notes')).toBeInTheDocument();
    expect(screen.getByText('Enrichment')).toBeInTheDocument();
  });

  it('should highlight the active tab', () => {
    render(
      <ContactDetailTabs activeTab="notes" onTabChange={mockOnTabChange} />
    );

    const notesTab = screen.getByText('Notes');
    const detailsTab = screen.getByText('Details');
    const enrichmentTab = screen.getByText('Enrichment');

    // Active tab should have active styling
    expect(notesTab).toHaveClass('border-blue-500', 'text-blue-600');

    // Inactive tabs should not have active styling
    expect(detailsTab).not.toHaveClass('border-blue-500', 'text-blue-600');
    expect(enrichmentTab).not.toHaveClass('border-blue-500', 'text-blue-600');
  });

  it('should call onTabChange when a tab is clicked', () => {
    render(
      <ContactDetailTabs activeTab="details" onTabChange={mockOnTabChange} />
    );

    const notesTab = screen.getByText('Notes');
    fireEvent.click(notesTab);

    expect(mockOnTabChange).toHaveBeenCalledWith('notes');
  });

  it('should call onTabChange for each tab', () => {
    render(
      <ContactDetailTabs activeTab="details" onTabChange={mockOnTabChange} />
    );

    // Click details tab
    fireEvent.click(screen.getByText('Details'));
    expect(mockOnTabChange).toHaveBeenCalledWith('details');

    // Click notes tab
    fireEvent.click(screen.getByText('Notes'));
    expect(mockOnTabChange).toHaveBeenCalledWith('notes');

    // Click enrichment tab
    fireEvent.click(screen.getByText('Enrichment'));
    expect(mockOnTabChange).toHaveBeenCalledWith('enrichment');

    expect(mockOnTabChange).toHaveBeenCalledTimes(3);
  });

  it('should support keyboard navigation', () => {
    render(
      <ContactDetailTabs activeTab="details" onTabChange={mockOnTabChange} />
    );

    const detailsTab = screen.getByText('Details');
    const notesTab = screen.getByText('Notes');

    // Focus on details tab
    detailsTab.focus();
    expect(detailsTab).toHaveFocus();

    // Tab to next element
    fireEvent.keyDown(detailsTab, { key: 'Tab' });
    expect(notesTab).toHaveFocus();
  });

  it('should activate tab on Enter key', () => {
    render(
      <ContactDetailTabs activeTab="details" onTabChange={mockOnTabChange} />
    );

    const notesTab = screen.getByText('Notes');
    fireEvent.keyDown(notesTab, { key: 'Enter' });

    expect(mockOnTabChange).toHaveBeenCalledWith('notes');
  });

  it('should activate tab on Space key', () => {
    render(
      <ContactDetailTabs activeTab="details" onTabChange={mockOnTabChange} />
    );

    const enrichmentTab = screen.getByText('Enrichment');
    fireEvent.keyDown(enrichmentTab, { key: ' ' });

    expect(mockOnTabChange).toHaveBeenCalledWith('enrichment');
  });

  it('should render with proper ARIA attributes', () => {
    render(
      <ContactDetailTabs activeTab="notes" onTabChange={mockOnTabChange} />
    );

    const tablist = screen.getByRole('tablist');
    expect(tablist).toBeInTheDocument();

    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(3);

    // Check active tab has correct ARIA attributes
    const activeTab = screen.getByRole('tab', { selected: true });
    expect(activeTab).toHaveTextContent('Notes');
    expect(activeTab).toHaveAttribute('aria-selected', 'true');

    // Check inactive tabs
    const inactiveTabs = screen
      .getAllByRole('tab')
      .filter((tab) => tab.getAttribute('aria-selected') === 'false');
    expect(inactiveTabs).toHaveLength(2);
  });

  it('should handle all possible activeTab values', () => {
    const { rerender } = render(
      <ContactDetailTabs activeTab="details" onTabChange={mockOnTabChange} />
    );

    expect(screen.getByText('Details')).toHaveClass('border-blue-500');

    rerender(
      <ContactDetailTabs activeTab="notes" onTabChange={mockOnTabChange} />
    );

    expect(screen.getByText('Notes')).toHaveClass('border-blue-500');

    rerender(
      <ContactDetailTabs activeTab="enrichment" onTabChange={mockOnTabChange} />
    );

    expect(screen.getByText('Enrichment')).toHaveClass('border-blue-500');
  });

  it('should maintain consistent styling across tabs', () => {
    render(
      <ContactDetailTabs activeTab="details" onTabChange={mockOnTabChange} />
    );

    const tabs = screen.getAllByRole('tab');

    tabs.forEach((tab) => {
      expect(tab).toHaveClass('px-4', 'py-2', 'border-b-2');
    });
  });

  it('should not break with invalid activeTab value', () => {
    render(
      <ContactDetailTabs
        activeTab="invalid"
        as
        any
        onTabChange={mockOnTabChange}
      />
    );

    // Should still render all tabs
    expect(screen.getByText('Details')).toBeInTheDocument();
    expect(screen.getByText('Notes')).toBeInTheDocument();
    expect(screen.getByText('Enrichment')).toBeInTheDocument();

    // No tab should be highlighted
    expect(screen.getByText('Details')).not.toHaveClass('border-blue-500');
    expect(screen.getByText('Notes')).not.toHaveClass('border-blue-500');
    expect(screen.getByText('Enrichment')).not.toHaveClass('border-blue-500');
  });
});
