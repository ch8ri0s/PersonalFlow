// SPDX-License-Identifier: EUPL-1.2
import type { Meta, StoryObj } from '@storybook/react-vite';
import GeneralSettingsPanel from '../GeneralSettingsPanel';
import type { GeneralSettings } from '../GeneralSettingsPanel';

const mockSettings: GeneralSettings = {
  language: 'en',
  theme: 'system',
  palette: 'default',
  displayDensity: 'comfortable',
  contactsPerPage: 20,
  companiesPerPage: 20,
};

const meta: Meta<typeof GeneralSettingsPanel> = {
  title: 'Components/Settings/GeneralSettingsPanel',
  component: GeneralSettingsPanel,
  parameters: {
    layout: 'padded',
  },
  args: {
    settings: mockSettings,
    onSettingsChange: (newSettings) => {
      // eslint-disable-next-line no-console
      console.log('Settings changed:', newSettings);
    },
  },
};

export default meta;

type Story = StoryObj<typeof GeneralSettingsPanel>;

export const Default: Story = {};

export const FrenchLanguage: Story = {
  args: {
    settings: {
      ...mockSettings,
      language: 'fr',
    },
  },
};

export const SmallPagination: Story = {
  args: {
    settings: {
      ...mockSettings,
      contactsPerPage: 10,
      companiesPerPage: 10,
    },
  },
};

export const LargePagination: Story = {
  args: {
    settings: {
      ...mockSettings,
      contactsPerPage: 100,
      companiesPerPage: 100,
    },
  },
};

export const WithLanguageChangeHandler: Story = {
  args: {
    onLanguageChange: async (language) => {
      // eslint-disable-next-line no-console
      console.log('Language changing to:', language);
      await new Promise((resolve) => setTimeout(resolve, 1000));
      // eslint-disable-next-line no-console
      console.log('Language changed successfully');
    },
  },
};
