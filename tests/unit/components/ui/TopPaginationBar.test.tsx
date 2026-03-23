// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TopPaginationBar } from '../../../../src/renderer/src/ui/VirtualizedDataTable/components/TopPaginationBar';

const defaultProps = {
  pageIndex: 4,
  totalPages: 500,
  pageSize: 20,
  totalRows: 10000,
  onFirstPage: vi.fn(),
  onPreviousPage: vi.fn(),
  onNextPage: vi.fn(),
  onLastPage: vi.fn(),
  onGoToPage: vi.fn(),
  onPageSizeChange: vi.fn(),
};

describe('TopPaginationBar', () => {
  it('should render page indicator with correct values', () => {
    render(<TopPaginationBar {...defaultProps} />);
    const input = screen.getByRole('spinbutton', { name: /go to page/i });
    expect(input).toHaveValue(5);
    expect(screen.getByText(/500/)).toBeInTheDocument();
  });

  it('should render range info', () => {
    render(<TopPaginationBar {...defaultProps} />);
    expect(screen.getByTestId('pagination-range-info')).toBeInTheDocument();
  });

  it('should disable first/prev buttons on first page', () => {
    render(<TopPaginationBar {...defaultProps} pageIndex={0} />);
    expect(screen.getByRole('button', { name: /first page/i })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: /previous page/i })
    ).toBeDisabled();
  });

  it('should disable next/last buttons on last page', () => {
    render(<TopPaginationBar {...defaultProps} pageIndex={499} />);
    expect(screen.getByRole('button', { name: /next page/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /last page/i })).toBeDisabled();
  });

  it('should call onGoToPage on Enter key', async () => {
    const onGoToPage = vi.fn();
    render(<TopPaginationBar {...defaultProps} onGoToPage={onGoToPage} />);
    const input = screen.getByRole('spinbutton', { name: /go to page/i });
    await userEvent.clear(input);
    await userEvent.type(input, '42{Enter}');
    expect(onGoToPage).toHaveBeenCalledWith(41);
  });

  it('should clamp out-of-range page input', async () => {
    const onGoToPage = vi.fn();
    render(
      <TopPaginationBar
        {...defaultProps}
        totalPages={10}
        onGoToPage={onGoToPage}
      />
    );
    const input = screen.getByRole('spinbutton', { name: /go to page/i });
    await userEvent.clear(input);
    await userEvent.type(input, '999{Enter}');
    expect(onGoToPage).toHaveBeenCalledWith(9);
  });

  it('should call navigation callbacks', async () => {
    render(<TopPaginationBar {...defaultProps} />);
    await userEvent.click(screen.getByRole('button', { name: /first page/i }));
    expect(defaultProps.onFirstPage).toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: /next page/i }));
    expect(defaultProps.onNextPage).toHaveBeenCalled();
  });

  it('should have aria-live on range info', () => {
    render(<TopPaginationBar {...defaultProps} />);
    expect(screen.getByTestId('pagination-range-info')).toHaveAttribute(
      'aria-live',
      'polite'
    );
  });
});
