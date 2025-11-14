import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import CompanyActionButtons from '../../../../src/renderer/src/components/Company/CompanyActionButtons';

describe('CompanyActionButtons', () => {
  const mockProps = {
    isAnalyzing: false,
    duplicatesCount: 0,
    companiesCount: 5,
    onUpdateCompanies: vi.fn(),
    onBulkEnrichment: vi.fn(),
    onMergeDuplicates: vi.fn(),
    onScanDuplicates: vi.fn(),
    onExtractFromContacts: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders primary action buttons', () => {
    render(<CompanyActionButtons {...mockProps} />);

    expect(screen.getByText('Update Companies')).toBeInTheDocument();
    expect(screen.getByText('Bulk Enhance')).toBeInTheDocument();
  });

  it('shows processing state when analyzing', () => {
    render(<CompanyActionButtons {...mockProps} isAnalyzing={true} />);

    expect(screen.getByText('Processing...')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /processing/i })).toBeDisabled();
  });

  it('calls onUpdateCompanies when Update Companies button is clicked', () => {
    render(<CompanyActionButtons {...mockProps} />);

    fireEvent.click(screen.getByText('Update Companies'));
    expect(mockProps.onUpdateCompanies).toHaveBeenCalledOnce();
  });

  it('calls onBulkEnrichment when Bulk Enhance button is clicked', () => {
    render(<CompanyActionButtons {...mockProps} />);

    fireEvent.click(screen.getByText('Bulk Enhance'));
    expect(mockProps.onBulkEnrichment).toHaveBeenCalledOnce();
  });

  it('shows duplicates button when duplicates exist', () => {
    render(<CompanyActionButtons {...mockProps} duplicatesCount={3} />);

    expect(screen.getByText('3 Duplicates')).toBeInTheDocument();
  });

  it('hides duplicates button when no duplicates exist', () => {
    render(<CompanyActionButtons {...mockProps} duplicatesCount={0} />);

    expect(screen.queryByText(/\d+ Duplicates/)).not.toBeInTheDocument();
  });

  it('renders secondary action buttons', () => {
    render(<CompanyActionButtons {...mockProps} />);

    expect(screen.getByText('Scan Duplicates')).toBeInTheDocument();
    expect(screen.getByText('Extract from Contacts')).toBeInTheDocument();
  });

  it('displays companies count', () => {
    render(<CompanyActionButtons {...mockProps} companiesCount={10} />);

    expect(screen.getByText('10 companies')).toBeInTheDocument();
  });

  it('calls onScanDuplicates when Scan Duplicates button is clicked', () => {
    render(<CompanyActionButtons {...mockProps} />);

    fireEvent.click(screen.getByText('Scan Duplicates'));
    expect(mockProps.onScanDuplicates).toHaveBeenCalledOnce();
  });

  it('calls onExtractFromContacts when Extract from Contacts button is clicked', () => {
    render(<CompanyActionButtons {...mockProps} />);

    fireEvent.click(screen.getByText('Extract from Contacts'));
    expect(mockProps.onExtractFromContacts).toHaveBeenCalledOnce();
  });

  it('disables all buttons when analyzing', () => {
    render(<CompanyActionButtons {...mockProps} isAnalyzing={true} duplicatesCount={2} />);

    const buttons = screen.getAllByRole('button');
    buttons.forEach(button => {
      expect(button).toBeDisabled();
    });
  });

  it('calls onMergeDuplicates when duplicates button is clicked', () => {
    render(<CompanyActionButtons {...mockProps} duplicatesCount={2} />);

    fireEvent.click(screen.getByText('2 Duplicates'));
    expect(mockProps.onMergeDuplicates).toHaveBeenCalledOnce();
  });
});