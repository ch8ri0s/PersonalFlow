import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { BatchSizeOption } from '../../../../src/renderer/src/components/BulkImport/components/BatchSizeOption';

/** BatchSizeOption (Story 93.10): the select is labelled by its label. */
describe('BatchSizeOption', () => {
  it('labels the select and reports a new size', () => {
    const onChange = vi.fn();
    render(<BatchSizeOption batchSize={100} onChange={onChange} />);
    const select = screen.getByLabelText('Batch Size');
    expect(select).toBe(screen.getByTestId('import-options-panel-batch-size'));
    expect(select).toHaveValue('100');
    fireEvent.change(select, { target: { value: '200' } });
    expect(onChange).toHaveBeenCalledWith(200);
  });
});
