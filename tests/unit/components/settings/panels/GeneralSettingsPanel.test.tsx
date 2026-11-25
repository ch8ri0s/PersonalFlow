import { vi, describe, it, expect, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, act } from '@testing-library/react';
import GeneralSettingsPanel from '../../../../../src/renderer/src/components/settings/panels/GeneralSettingsPanel';
import { useUIStore } from '../../../../../src/renderer/src/stores/uiStore';

const mockSettings = {
  language: 'en' as const,
  theme: 'system' as const,
  palette: 'default' as const,
  displayDensity: 'comfortable' as const,
  contactsPerPage: 20 as const,
  companiesPerPage: 20 as const,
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
    expect(
      screen.getByText('Customize your application preferences')
    ).toBeInTheDocument();
  });

  // Theme Section Tests
  it('renders theme selector with current value', () => {
    render(
      <GeneralSettingsPanel
        settings={{ ...mockSettings, theme: 'dark' }}
        onSettingsChange={() => {}}
      />
    );

    expect(screen.getByText('Theme')).toBeInTheDocument();
    expect(screen.getByText('Dark')).toBeInTheDocument();
  });

  it('renders all theme options', async () => {
    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={() => {}}
      />
    );

    const themeSelect = screen.getByTestId(
      'general-settings-panel-theme-select'
    );
    fireEvent.click(themeSelect);

    const lightOptions = await screen.findAllByText('Light');
    expect(lightOptions.length).toBeGreaterThan(0);

    const darkOptions = await screen.findAllByText('Dark');
    expect(darkOptions.length).toBeGreaterThan(0);

    const systemOptions = await screen.findAllByText('System');
    expect(systemOptions.length).toBeGreaterThan(0);
  });

  it('calls onSettingsChange when theme is changed', async () => {
    const mockOnSettingsChange = vi.fn();

    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={mockOnSettingsChange}
      />
    );

    const themeSelect = screen.getByTestId(
      'general-settings-panel-theme-select'
    );
    fireEvent.click(themeSelect);

    const darkOption = await screen.findByRole('option', { name: 'Dark' });
    fireEvent.click(darkOption);

    expect(mockOnSettingsChange).toHaveBeenCalledWith({ theme: 'dark' });
  });

  it('calls onThemeChange when provided', async () => {
    const mockOnThemeChange = vi.fn();
    const mockOnSettingsChange = vi.fn();

    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={mockOnSettingsChange}
        onThemeChange={mockOnThemeChange}
      />
    );

    const themeSelect = screen.getByTestId(
      'general-settings-panel-theme-select'
    );
    fireEvent.click(themeSelect);

    const darkOption = await screen.findByRole('option', { name: 'Dark' });
    fireEvent.click(darkOption);

    expect(mockOnThemeChange).toHaveBeenCalledWith('dark');
    expect(mockOnSettingsChange).toHaveBeenCalledWith({ theme: 'dark' });
  });

  // Language Section Tests
  it('displays current language setting', () => {
    render(
      <GeneralSettingsPanel
        settings={{ ...mockSettings, language: 'fr' }}
        onSettingsChange={() => {}}
      />
    );

    expect(screen.getByText('Français')).toBeInTheDocument();
  });

  it('calls onSettingsChange when language is changed', async () => {
    const mockOnSettingsChange = vi.fn();

    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={mockOnSettingsChange}
      />
    );

    const languageSelect = screen.getByTestId(
      'general-settings-panel-language-select'
    );
    fireEvent.click(languageSelect);

    const frenchOption = await screen.findByText('Français');
    fireEvent.click(frenchOption);

    expect(mockOnSettingsChange).toHaveBeenCalledWith({ language: 'fr' });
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

    const languageSelect = screen.getByTestId(
      'general-settings-panel-language-select'
    );
    fireEvent.click(languageSelect);

    const frenchOption = await screen.findByText('Français');
    fireEvent.click(frenchOption);

    await new Promise((resolve) => setTimeout(resolve, 0));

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

    const languageSelect = screen.getByTestId(
      'general-settings-panel-language-select'
    );
    fireEvent.click(languageSelect);

    const englishOptions = await screen.findAllByText('English');
    expect(englishOptions.length).toBeGreaterThan(0);

    const frenchOptions = await screen.findAllByText('Français');
    expect(frenchOptions.length).toBeGreaterThan(0);
  });

  // Display Density Section Tests
  it('renders density selector with current value', () => {
    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={() => {}}
      />
    );

    expect(screen.getByText('Display Density')).toBeInTheDocument();
    expect(screen.getByText('Comfortable')).toBeInTheDocument();
  });

  it('calls onSettingsChange when density is changed', async () => {
    const mockOnSettingsChange = vi.fn();

    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={mockOnSettingsChange}
      />
    );

    const densitySelect = screen.getByTestId(
      'general-settings-panel-density-select'
    );
    fireEvent.click(densitySelect);

    const compactOption = await screen.findByRole('option', {
      name: 'Compact',
    });
    fireEvent.click(compactOption);

    expect(mockOnSettingsChange).toHaveBeenCalledWith({
      displayDensity: 'compact',
    });
  });

  it('renders all density options', async () => {
    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={() => {}}
      />
    );

    const densitySelect = screen.getByTestId(
      'general-settings-panel-density-select'
    );
    fireEvent.click(densitySelect);

    const comfortableOptions = await screen.findAllByText('Comfortable');
    expect(comfortableOptions.length).toBeGreaterThan(0);

    const compactOptions = await screen.findAllByText('Compact');
    expect(compactOptions.length).toBeGreaterThan(0);
  });

  // Pagination Section Tests
  it('displays current pagination setting', () => {
    render(
      <GeneralSettingsPanel
        settings={{ ...mockSettings, contactsPerPage: 50 }}
        onSettingsChange={() => {}}
      />
    );

    expect(screen.getByText('50')).toBeInTheDocument();
  });

  it('calls onSettingsChange with both pagination values when pagination is changed', async () => {
    const mockOnSettingsChange = vi.fn();

    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={mockOnSettingsChange}
      />
    );

    const paginationSelect = screen.getByTestId(
      'general-settings-panel-pagination-select'
    );
    fireEvent.click(paginationSelect);

    const hundredOption = await screen.findByText('100');
    fireEvent.click(hundredOption);

    expect(mockOnSettingsChange).toHaveBeenCalledWith({
      contactsPerPage: 100,
      companiesPerPage: 100,
    });
    // The tables page from the pagination store: it follows the setting.
    const { paginationState } = useUIStore.getState();
    expect(paginationState.contacts.pageSize).toBe(100);
    expect(paginationState.companies.pageSize).toBe(100);
    expect(paginationState.contacts.pageIndex).toBe(0);
  });

  it('renders all pagination options', async () => {
    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={() => {}}
      />
    );

    const paginationSelect = screen.getByTestId(
      'general-settings-panel-pagination-select'
    );
    fireEvent.click(paginationSelect);

    const tenOptions = await screen.findAllByText('10');
    expect(tenOptions.length).toBeGreaterThan(0);

    const twentyOptions = await screen.findAllByText('20');
    expect(twentyOptions.length).toBeGreaterThan(0);

    const fiftyOptions = await screen.findAllByText('50');
    expect(fiftyOptions.length).toBeGreaterThan(0);

    const hundredOptions = await screen.findAllByText('100');
    expect(hundredOptions.length).toBeGreaterThan(0);
  });

  // Renders all four sections
  it('renders all four setting sections', () => {
    render(
      <GeneralSettingsPanel
        settings={mockSettings}
        onSettingsChange={() => {}}
      />
    );

    expect(screen.getByText('Theme')).toBeInTheDocument();
    // Language appears twice: as label and as description
    expect(screen.getAllByText('Language').length).toBeGreaterThan(0);
    expect(screen.getByText('Display Density')).toBeInTheDocument();
    expect(screen.getByText('Table Pagination')).toBeInTheDocument();
  });

  // Story 87.11 — "Expand sidebar on hover", bound to the nav rail slice
  describe('expand sidebar on hover', () => {
    beforeEach(() => {
      localStorage.clear();
      useUIStore.setState({ expandOnHover: true });
    });

    const renderPanel = (testId?: string) =>
      render(
        <GeneralSettingsPanel
          settings={mockSettings}
          onSettingsChange={() => {}}
          data-testid={testId}
        />
      );

    it('renders the row with its label and description', () => {
      renderPanel();

      const row = screen.getByTestId(
        'general-settings-panel-expand-on-hover-row'
      );
      expect(row).toHaveTextContent('Expand sidebar on hover');
      expect(row).toHaveTextContent(
        'Expand the rail when the pointer rests on it or keyboard focus enters it'
      );
    });

    it('reads the slice: checked when on, unchecked when off', () => {
      const { unmount } = renderPanel();
      const switchOn = screen.getByTestId(
        'general-settings-panel-expand-on-hover-switch'
      );
      expect(switchOn).toHaveAttribute('aria-checked', 'true');
      expect(switchOn).toHaveAccessibleName('Expand sidebar on hover');
      expect(switchOn).toHaveAccessibleDescription(
        'Expand the rail when the pointer rests on it or keyboard focus enters it'
      );
      unmount();

      useUIStore.setState({ expandOnHover: false });
      renderPanel();
      expect(
        screen.getByTestId('general-settings-panel-expand-on-hover-switch')
      ).toHaveAttribute('aria-checked', 'false');
    });

    it('writes through setExpandOnHover and persists it', () => {
      renderPanel();
      const toggle = screen.getByTestId(
        'general-settings-panel-expand-on-hover-switch'
      );

      fireEvent.click(toggle);
      expect(useUIStore.getState().expandOnHover).toBe(false);
      expect(localStorage.getItem('personalflow:sidebarExpandOnHover')).toBe(
        'false'
      );
      expect(toggle).toHaveAttribute('aria-checked', 'false');

      fireEvent.click(toggle);
      expect(useUIStore.getState().expandOnHover).toBe(true);
      expect(localStorage.getItem('personalflow:sidebarExpandOnHover')).toBe(
        'true'
      );
    });

    it('follows a slice change made elsewhere (no local copy)', () => {
      renderPanel();
      act(() => useUIStore.getState().setExpandOnHover(false));

      expect(
        screen.getByTestId('general-settings-panel-expand-on-hover-switch')
      ).toHaveAttribute('aria-checked', 'false');
    });

    it('prefixes its test ids with the panel test id', () => {
      renderPanel('custom');

      expect(
        screen.getByTestId('custom-expand-on-hover-row')
      ).toBeInTheDocument();
      expect(
        screen.getByTestId('custom-expand-on-hover-switch')
      ).toBeInTheDocument();
    });
  });
});
