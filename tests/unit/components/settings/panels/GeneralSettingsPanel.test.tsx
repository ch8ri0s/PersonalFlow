import { vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
// Jest globals are automatically available
import GeneralSettingsPanel from '../../../../../src/renderer/src/components/settings/panels/GeneralSettingsPanel';

const mockSettings = {
  language: 'en' as const,
  contactsPerPage: 25 as const,
  companiesPerPage: 25 as const,
};

describe('GeneralSettingsPanel', () => {
  it('renders panel with correct title and description', () => {
    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={() => {}}
      />
    );

    expect(screen.getByText('Application Settings')).toBeInTheDocument();
    expect(screen.getByText('Customize your application preferences')).toBeInTheDocument();
  });

  it('displays current language setting', () => {
    render(
      <GeneralSettingsPanel
        settings={{ ...mockSettings, language: 'fr' }}
        onSettingsChange={() => {}}
      />
    );

    expect(screen.getByText('Français')).toBeInTheDocument();
  });

  it('displays current pagination setting', () => {
    render(
      <GeneralSettingsPanel
        settings={{ ...mockSettings, contactsPerPage: 50 }}
        onSettingsChange={() => {}}
      />
    );

    expect(screen.getByText('50')).toBeInTheDocument();
  });

  it('calls onSettingsChange when language is changed', async () => {
    const mockOnSettingsChange = vi.fn();

    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={mockOnSettingsChange}
      />
    );

    // Click language selector
    const languageSelect = screen.getByTestId('general-settings-panel-language-select');
    fireEvent.click(languageSelect);

    // Select French
    const frenchOption = await screen.findByText('Français');
    fireEvent.click(frenchOption);

    expect(mockOnSettingsChange).toHaveBeenCalledWith({ language: 'fr' });
  });

  it('calls onSettingsChange with both pagination values when pagination is changed', async () => {
    const mockOnSettingsChange = vi.fn();

    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={mockOnSettingsChange}
      />
    );

    // Click pagination selector
    const paginationSelect = screen.getByTestId('general-settings-panel-pagination-select');
    fireEvent.click(paginationSelect);

    // Select 100
    const hundredOption = await screen.findByText('100');
    fireEvent.click(hundredOption);

    expect(mockOnSettingsChange).toHaveBeenCalledWith({
      contactsPerPage: 100,
      companiesPerPage: 100,
    });
  });

  it('calls onLanguageChange when provided', async () => {
    const mockOnLanguageChange = vi.fn().mockResolvedValue(undefined);
    const mockOnSettingsChange = vi.fn();

    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={mockOnSettingsChange}
        onLanguageChange={mockOnLanguageChange}
      />
    );

    // Click language selector
    const languageSelect = screen.getByTestId('general-settings-panel-language-select');
    fireEvent.click(languageSelect);

    // Select French (since German is not available)
    const frenchOption = await screen.findByText('Français');
    fireEvent.click(frenchOption);

    // Wait for async operations to complete
    await new Promise(resolve => setTimeout(resolve, 0));

    expect(mockOnLanguageChange).toHaveBeenCalledWith('fr');
    expect(mockOnSettingsChange).toHaveBeenCalledWith({ language: 'fr' });
  });

  it('renders all language options', async () => {
    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={() => {}}
      />
    );

    // Open language dropdown
    const languageSelect = screen.getByTestId('general-settings-panel-language-select');
    fireEvent.click(languageSelect);

    // Check available language options (only English and French are supported)
    // Use getAllByText to handle multiple elements and just check that we have them
    const englishOptions = await screen.findAllByText('English');
    expect(englishOptions.length).toBeGreaterThan(0);

    const frenchOptions = await screen.findAllByText('Français');
    expect(frenchOptions.length).toBeGreaterThan(0);
  });

  it('renders all pagination options', async () => {
    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={() => {}}
      />
    );

    // Open pagination dropdown
    const paginationSelect = screen.getByTestId('general-settings-panel-pagination-select');
    fireEvent.click(paginationSelect);

    // Check all pagination options - use getAllByText since numbers might appear multiple times
    const tenOptions = await screen.findAllByText('10');
    expect(tenOptions.length).toBeGreaterThan(0);

    const twentyFiveOptions = await screen.findAllByText('25');
    expect(twentyFiveOptions.length).toBeGreaterThan(0);

    const fiftyOptions = await screen.findAllByText('50');
    expect(fiftyOptions.length).toBeGreaterThan(0);

    const hundredOptions = await screen.findAllByText('100');
    expect(hundredOptions.length).toBeGreaterThan(0);
  });
});