import React from 'react';
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { StreamlinedCompanyDialog } from '../../../src/renderer/src/components/contact/StreamlinedCompanyDialog';
import type { CompanyExtractionData } from '../../../src/renderer/src/hooks/domain/useStreamlinedWorkflow';

describe('StreamlinedCompanyDialog', () => {
  const mockOnOpenChange = vi.fn();
  const mockOnConfirm = vi.fn();

  const sampleCompanyExtractionData: CompanyExtractionData = {
    extractedCompanies: [{
      name: 'Acme Corporation',
      domain: 'acmecorp.com',
      confidence: 0.9,
      source: 'domain' as const,
      isExisting: false
    }]
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('should render the dialog with extracted company information', () => {
      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={sampleCompanyExtractionData}
          onConfirm={mockOnConfirm}
        />
      );

      expect(screen.getByText('Company Detected')).toBeInTheDocument();
      expect(screen.getByText('Acme Corporation')).toBeInTheDocument();
      expect(screen.getByText('Domain: acmecorp.com')).toBeInTheDocument();
      expect(screen.getByText('90% confidence')).toBeInTheDocument();
      expect(screen.getByText('Source: Email domain')).toBeInTheDocument();
    });

    it('should display confidence level with appropriate styling', () => {
      const highConfidenceData: CompanyExtractionData = {
        extractedCompanies: [{
          name: 'High Confidence Corp',
          confidence: 0.95,
          source: 'domain' as const,
          isExisting: false
        }]
      };

      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={highConfidenceData}
          onConfirm={mockOnConfirm}
        />
      );

      expect(screen.getByText('95% confidence')).toBeInTheDocument();
    });

    it('should show signature source for signature-based extraction', () => {
      const signatureData: CompanyExtractionData = {
        extractedCompanies: [{
          name: 'Signature Corp',
          confidence: 0.8,
          source: 'signature' as const,
          isExisting: false
        }]
      };

      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={signatureData}
          onConfirm={mockOnConfirm}
        />
      );

      expect(screen.getByText('Source: Email signature')).toBeInTheDocument();
    });
  });

  describe('Action Selection', () => {
    it('should have "Create new company" selected by default', () => {
      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={sampleCompanyExtractionData}
          onConfirm={mockOnConfirm}
        />
      );

      const createRadio = screen.getByRole('radio', { name: /create new company/i });
      expect(createRadio).toBeChecked();
    });

    it('should show company name input when "Create new company" is selected', () => {
      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={sampleCompanyExtractionData}
          onConfirm={mockOnConfirm}
        />
      );

      const companyInput = screen.getByDisplayValue('Acme Corporation');
      expect(companyInput).toBeInTheDocument();
    });

    it('should allow selecting "Select existing company" option', () => {
      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={sampleCompanyExtractionData}
          onConfirm={mockOnConfirm}
        />
      );

      const selectRadio = screen.getByRole('radio', { name: /select existing company/i });
      fireEvent.click(selectRadio);

      expect(selectRadio).toBeChecked();
      expect(screen.getByText(/search and select an existing company/i)).toBeInTheDocument();
    });

    it('should allow selecting "Skip company creation" option', () => {
      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={sampleCompanyExtractionData}
          onConfirm={mockOnConfirm}
        />
      );

      const skipRadio = screen.getByRole('radio', { name: /skip company creation/i });
      fireEvent.click(skipRadio);

      expect(skipRadio).toBeChecked();
      expect(screen.getByText(/create contact without company association/i)).toBeInTheDocument();
    });

    it('should update company name when user types in the input field', () => {
      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={sampleCompanyExtractionData}
          onConfirm={mockOnConfirm}
        />
      );

      const companyInput = screen.getByDisplayValue('Acme Corporation');
      fireEvent.change(companyInput, { target: { value: 'Updated Company Name' } });

      expect(screen.getByDisplayValue('Updated Company Name')).toBeInTheDocument();
    });
  });

  describe('Form Submission', () => {
    it('should call onConfirm with create action when Continue is clicked', async () => {
      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={sampleCompanyExtractionData}
          onConfirm={mockOnConfirm}
        />
      );

      const continueButton = screen.getByRole('button', { name: /continue/i });
      fireEvent.click(continueButton);

      await waitFor(() => {
        expect(mockOnConfirm).toHaveBeenCalledWith({
          action: 'create',
          companyName: 'Acme Corporation'
        });
      });
    });

    it('should call onConfirm with skip action when skip is selected', async () => {
      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={sampleCompanyExtractionData}
          onConfirm={mockOnConfirm}
        />
      );

      const skipRadio = screen.getByRole('radio', { name: /skip company creation/i });
      fireEvent.click(skipRadio);

      const continueButton = screen.getByRole('button', { name: /continue/i });
      fireEvent.click(continueButton);

      await waitFor(() => {
        expect(mockOnConfirm).toHaveBeenCalledWith({
          action: 'skip'
        });
      });
    });

    it('should disable Continue button when create is selected but company name is empty', () => {
      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={sampleCompanyExtractionData}
          onConfirm={mockOnConfirm}
        />
      );

      const companyInput = screen.getByDisplayValue('Acme Corporation');
      fireEvent.change(companyInput, { target: { value: '' } });

      const continueButton = screen.getByRole('button', { name: /continue/i });
      expect(continueButton).toBeDisabled();
    });

    it('should disable Continue button when select is chosen but no company is selected', () => {
      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={sampleCompanyExtractionData}
          onConfirm={mockOnConfirm}
        />
      );

      const selectRadio = screen.getByRole('radio', { name: /select existing company/i });
      fireEvent.click(selectRadio);

      const continueButton = screen.getByRole('button', { name: /continue/i });
      expect(continueButton).toBeDisabled();
    });

    it('should show processing state when isExecuting is true', () => {
      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={sampleCompanyExtractionData}
          onConfirm={mockOnConfirm}
          isExecuting={true}
        />
      );

      expect(screen.getByText('Processing...')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /processing/i })).toBeDisabled();
    });

    it('should call onOpenChange when Cancel is clicked', () => {
      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={sampleCompanyExtractionData}
          onConfirm={mockOnConfirm}
        />
      );

      const cancelButton = screen.getByRole('button', { name: /cancel/i });
      fireEvent.click(cancelButton);

      expect(mockOnOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe('Edge Cases', () => {
    it('should handle missing domain gracefully', () => {
      const dataWithoutDomain: CompanyExtractionData = {
        extractedCompanies: [{
          name: 'Company Without Domain',
          confidence: 0.7,
          source: 'signature' as const,
          isExisting: false
        }]
      };

      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={dataWithoutDomain}
          onConfirm={mockOnConfirm}
        />
      );

      expect(screen.getByText('Company Without Domain')).toBeInTheDocument();
      expect(screen.queryByText(/Domain:/)).not.toBeInTheDocument();
    });

    it('should handle low confidence scores with appropriate styling', () => {
      const lowConfidenceData: CompanyExtractionData = {
        extractedCompanies: [{
          name: 'Low Confidence Corp',
          confidence: 0.4,
          source: 'domain' as const,
          isExisting: false
        }]
      };

      render(
        <StreamlinedCompanyDialog
          open={true}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={lowConfidenceData}
          onConfirm={mockOnConfirm}
        />
      );

      expect(screen.getByText('40% confidence')).toBeInTheDocument();
    });

    it('should not render when dialog is closed', () => {
      render(
        <StreamlinedCompanyDialog
          open={false}
          onOpenChange={mockOnOpenChange}
          companyExtractionData={sampleCompanyExtractionData}
          onConfirm={mockOnConfirm}
        />
      );

      expect(screen.queryByText('Company Detected')).not.toBeInTheDocument();
    });
  });
});