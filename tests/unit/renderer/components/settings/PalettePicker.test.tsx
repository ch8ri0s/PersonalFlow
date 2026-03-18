import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { PalettePicker } from '../../../../../src/renderer/src/components/settings/components/PalettePicker';

describe('PalettePicker', () => {
  it('renders all 4 palette swatches', () => {
    render(<PalettePicker value="navy" onChange={vi.fn()} />);
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(4);
  });

  it('marks active palette as checked', () => {
    render(<PalettePicker value="ocean" onChange={vi.fn()} />);
    const radios = screen.getAllByRole('radio');
    const checked = radios.filter(
      (r) => r.getAttribute('aria-checked') === 'true'
    );
    expect(checked).toHaveLength(1);
    expect(checked[0]).toHaveAttribute('aria-label', 'settings.paletteOcean');
  });

  it('marks non-active palettes as unchecked', () => {
    render(<PalettePicker value="navy" onChange={vi.fn()} />);
    const radios = screen.getAllByRole('radio');
    const unchecked = radios.filter(
      (r) => r.getAttribute('aria-checked') === 'false'
    );
    expect(unchecked).toHaveLength(3);
  });

  it('calls onChange when a swatch is clicked', () => {
    const onChange = vi.fn();
    render(<PalettePicker value="navy" onChange={onChange} />);
    const slate = screen.getByRole('radio', { name: 'settings.paletteSlate' });
    fireEvent.click(slate);
    expect(onChange).toHaveBeenCalledWith('slate');
  });

  it('uses radiogroup role for accessibility', () => {
    render(<PalettePicker value="navy" onChange={vi.fn()} />);
    expect(screen.getByRole('radiogroup')).toBeInTheDocument();
  });

  it('forwards data-testid to swatches', () => {
    render(
      <PalettePicker value="navy" onChange={vi.fn()} data-testid="palette" />
    );
    expect(screen.getByTestId('palette')).toBeInTheDocument();
    expect(screen.getByTestId('palette-navy')).toBeInTheDocument();
    expect(screen.getByTestId('palette-slate')).toBeInTheDocument();
  });
});
