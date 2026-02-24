// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { EntityInfoField } from '../EntityInfoField';
import { MapPin } from 'lucide-react';
import React from 'react';

// Mock InlineEditField
vi.mock('../InlineEditField', () => ({
  InlineEditField: (props: {
    value: string;
    placeholder?: string;
    'data-testid'?: string;
    'aria-label'?: string;
  }) => (
    <input
      data-testid={props['data-testid']}
      defaultValue={props.value}
      placeholder={props.placeholder}
      aria-label={props['aria-label']}
    />
  ),
}));

describe('EntityInfoField', () => {
  it('should render label and value', () => {
    render(
      <EntityInfoField
        label="Location"
        value="New York"
        data-testid="test-field"
      />
    );

    expect(screen.getByText('Location')).toBeInTheDocument();
    expect(screen.getByText('New York')).toBeInTheDocument();
  });

  it('should render icon when provided', () => {
    const { container } = render(
      <EntityInfoField
        icon={MapPin}
        label="Location"
        value="NYC"
        data-testid="test-field"
      />
    );

    // Icon should be aria-hidden
    const icon = container.querySelector('[aria-hidden="true"]');
    expect(icon).toBeInTheDocument();
  });

  it('should render InlineEditField when onSave is provided', () => {
    const onSave = vi.fn();
    render(
      <EntityInfoField
        label="Bio"
        value="Hello"
        onSave={onSave}
        data-testid="test-field"
      />
    );

    // InlineEditField renders an input (from mock)
    const input = screen.getByTestId('test-field-field');
    expect(input).toBeInTheDocument();
    expect(input).toHaveValue('Hello');
  });

  it('should render static text when no onSave', () => {
    render(
      <EntityInfoField
        label="Size"
        value="50-100"
        data-testid="test-field"
      />
    );

    expect(screen.getByText('50-100')).toBeInTheDocument();
  });

  it('should render placeholder when value is empty and read-only', () => {
    render(
      <EntityInfoField
        label="Bio"
        value=""
        placeholder="Add bio..."
        data-testid="test-field"
      />
    );

    expect(screen.getByText('Add bio...')).toBeInTheDocument();
  });

  it('should use renderValue when provided and has value', () => {
    render(
      <EntityInfoField
        label="Website"
        value="https://example.com"
        renderValue={(val) => <a href={val}>Visit</a>}
        data-testid="test-field"
      />
    );

    expect(screen.getByText('Visit')).toBeInTheDocument();
  });

  it('should not render InlineEditField when disabled', () => {
    const onSave = vi.fn();
    render(
      <EntityInfoField
        label="Name"
        value="Test"
        onSave={onSave}
        disabled={true}
        data-testid="test-field"
      />
    );

    // Should show static text instead of inline edit
    expect(screen.getByText('Test')).toBeInTheDocument();
    expect(screen.queryByTestId('test-field-field')).not.toBeInTheDocument();
  });

  it('should render data-testid on container', () => {
    render(
      <EntityInfoField
        label="Location"
        value="NYC"
        data-testid="my-field"
      />
    );

    expect(screen.getByTestId('my-field')).toBeInTheDocument();
  });
});
