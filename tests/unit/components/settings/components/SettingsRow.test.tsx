import React from 'react';
import { render, screen } from '@testing-library/react';
// Jest globals are automatically available
import SettingsRow from '../../../../../src/renderer/src/components/settings/components/SettingsRow';

describe('SettingsRow', () => {
  it('renders label and description correctly', () => {
    render(
      <SettingsRow label={'Test Label'} description={'Test description'}>
        <div>Test Child</div>
      </SettingsRow>
    );

    expect(screen.getByText('Test Label')).toBeInTheDocument();
    expect(screen.getByText('Test description')).toBeInTheDocument();
    expect(screen.getByText('Test Child')).toBeInTheDocument();
  });

  it('applies correct CSS classes for layout', () => {
    const { container } = render(
      <SettingsRow label={'Test'} description={'Description'}>
        <button>Action</button>
      </SettingsRow>
    );

    const rowElement = container.firstChild as HTMLElement;
    expect(rowElement).toHaveClass('flex', 'items-center', 'justify-between');
  });

  it('renders children in the correct position', () => {
    render(
      <SettingsRow label={'Label'} description={'Description'}>
        <button data-testid="action-button">Action</button>
      </SettingsRow>
    );

    const button = screen.getByTestId('action-button');
    expect(button).toBeInTheDocument();
  });

  it('applies proper styling to label and description', () => {
    render(
      <SettingsRow label={'Test Label'} description={'Test description'}>
        <div>Child</div>
      </SettingsRow>
    );

    const label = screen.getByText('Test Label');
    const description = screen.getByText('Test description');

    expect(label).toHaveClass('text-foreground', 'font-medium');
    expect(description).toHaveClass('text-sm', 'text-muted-foreground');
  });
});
describe('SettingsRow descriptionId', () => {
  it('gives the description the id a control can point at', () => {
    render(
      <SettingsRow label="L" description="D" descriptionId="row-desc">
        <div>Child</div>
      </SettingsRow>
    );

    expect(screen.getByText('D')).toHaveAttribute('id', 'row-desc');
  });

  it('leaves the description without an id by default', () => {
    render(
      <SettingsRow label="L" description="D">
        <div>Child</div>
      </SettingsRow>
    );

    expect(screen.getByText('D')).not.toHaveAttribute('id');
  });
});
