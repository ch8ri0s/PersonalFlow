/**
 * BulkExportDialog Component Tests
 * Story 1.13: Bulk Operations on Contacts
 */

import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BulkExportDialog } from '../../../../src/renderer/src/components/ContactTable/BulkExportDialog';

// Mock the translation hook
vi.mock('../../../../src/renderer/src/hooks', () => ({
  useTranslation: () => ({
    tContacts: (key: string, params?: Record<string, unknown>) => {
      if (key === 'bulkActions.exportTitle') {
        return 'Export Contacts';
      }
      if (key === 'bulkActions.exportDescription') {
        return `Export ${params?.count || 5} selected contacts to a file.`;
      }
      if (key === 'bulkActions.selectFormat') {
        return 'Select export format';
      }
      if (key === 'bulkActions.exporting') {
        return 'Exporting...';
      }
      if (key === 'bulkActions.exportConfirm') {
        return `Export ${params?.count || 5} contacts`;
      }
      if (key === 'bulkActions.exportCsvDescription') {
        return 'Comma-separated values, compatible with Excel';
      }
      if (key === 'bulkActions.exportJsonDescription') {
        return 'JSON format, useful for developers';
      }
      if (key === 'bulkActions.exportVcardDescription') {
        return 'vCard format, compatible with contact apps';
      }
      return key;
    },
    tCommon: (key: string) => {
      if (key === 'cancel') return 'Cancel';
      return key;
    },
  }),
}));

describe('BulkExportDialog', () => {
  const defaultProps = {
    open: true,
    onOpenChange: vi.fn(),
    count: 5,
    onConfirm: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Rendering', () => {
    it('renders dialog when open is true', () => {
      render(<BulkExportDialog {...defaultProps} />);
      expect(screen.getByTestId('bulk-export-dialog')).toBeInTheDocument();
    });

    it('does not render dialog when open is false', () => {
      render(<BulkExportDialog {...defaultProps} open={false} />);
      expect(
        screen.queryByTestId('bulk-export-dialog')
      ).not.toBeInTheDocument();
    });

    it('displays title', () => {
      render(<BulkExportDialog {...defaultProps} />);
      expect(screen.getByText('Export Contacts')).toBeInTheDocument();
    });

    it('displays format selector', () => {
      render(<BulkExportDialog {...defaultProps} />);
      expect(screen.getByTestId('export-format-selector')).toBeInTheDocument();
    });

    it('renders all format options', () => {
      render(<BulkExportDialog {...defaultProps} />);
      expect(screen.getByText('CSV')).toBeInTheDocument();
      expect(screen.getByText('JSON')).toBeInTheDocument();
      expect(screen.getByText('VCARD')).toBeInTheDocument();
    });

    it('renders cancel and confirm buttons', () => {
      render(<BulkExportDialog {...defaultProps} />);
      expect(screen.getByTestId('bulk-export-cancel')).toBeInTheDocument();
      expect(screen.getByTestId('bulk-export-confirm')).toBeInTheDocument();
    });
  });

  describe('Interactions', () => {
    it('has csv radio button', () => {
      render(<BulkExportDialog {...defaultProps} />);
      const csvRadio = document.getElementById('format-csv');
      expect(csvRadio).toBeInTheDocument();
    });

    it('calls onConfirm with csv format by default', () => {
      render(<BulkExportDialog {...defaultProps} />);
      fireEvent.click(screen.getByTestId('bulk-export-confirm'));
      expect(defaultProps.onConfirm).toHaveBeenCalledWith('csv');
    });

    it('has json radio button', () => {
      render(<BulkExportDialog {...defaultProps} />);
      const jsonRadio = document.getElementById('format-json');
      expect(jsonRadio).toBeInTheDocument();
    });

    it('has vcard radio button', () => {
      render(<BulkExportDialog {...defaultProps} />);
      const vcardRadio = document.getElementById('format-vcard');
      expect(vcardRadio).toBeInTheDocument();
    });

    it('calls onOpenChange with false when cancel button is clicked', () => {
      render(<BulkExportDialog {...defaultProps} />);
      fireEvent.click(screen.getByTestId('bulk-export-cancel'));
      expect(defaultProps.onOpenChange).toHaveBeenCalledWith(false);
    });
  });

  describe('Loading State', () => {
    it('disables cancel button when isExporting is true', () => {
      render(<BulkExportDialog {...defaultProps} isExporting={true} />);
      expect(screen.getByTestId('bulk-export-cancel')).toBeDisabled();
    });

    it('disables confirm button when isExporting is true', () => {
      render(<BulkExportDialog {...defaultProps} isExporting={true} />);
      expect(screen.getByTestId('bulk-export-confirm')).toBeDisabled();
    });

    it('shows loading text when isExporting is true', () => {
      render(<BulkExportDialog {...defaultProps} isExporting={true} />);
      expect(screen.getByTestId('bulk-export-confirm')).toHaveTextContent(
        'Exporting...'
      );
    });
  });

  describe('State Reset', () => {
    it('confirms csv format after reopening dialog', () => {
      const { rerender } = render(<BulkExportDialog {...defaultProps} />);

      // Close dialog
      rerender(<BulkExportDialog {...defaultProps} open={false} />);

      // Reopen dialog
      rerender(<BulkExportDialog {...defaultProps} open={true} />);

      // Confirm should still work with default csv format
      fireEvent.click(screen.getByTestId('bulk-export-confirm'));
      expect(defaultProps.onConfirm).toHaveBeenCalledWith('csv');
    });
  });
});
