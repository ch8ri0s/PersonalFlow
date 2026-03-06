// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../../../i18n/index';
import { OnboardingComplete } from '../OnboardingComplete';

const meta: Meta<typeof OnboardingComplete> = {
  title: 'Pages/Onboarding/OnboardingComplete',
  component: OnboardingComplete,
  parameters: {
    layout: 'fullscreen',
  },
  decorators: [
    (Story, { args }) => {
      const source = (args as Record<string, unknown>).source ?? 'gmail';
      const contacts = (args as Record<string, unknown>).contacts ?? '12';
      const companies = (args as Record<string, unknown>).companies ?? '4';
      const relationships =
        (args as Record<string, unknown>).relationships ?? '8';

      const search = new URLSearchParams({
        source: String(source),
        contacts: String(contacts),
        companies: String(companies),
        relationships: String(relationships),
      }).toString();

      return (
        <MemoryRouter initialEntries={[`/onboarding/complete?${search}`]}>
          <I18nextProvider i18n={i18n}>
            <Routes>
              <Route path="/onboarding/complete" element={<Story />} />
            </Routes>
          </I18nextProvider>
        </MemoryRouter>
      );
    },
  ],
};

export default meta;
type Story = StoryObj<typeof OnboardingComplete>;

/** Gmail completion with imported stats */
export const GmailComplete: Story = {
  args: {
    source: 'gmail',
    contacts: '12',
    companies: '4',
    relationships: '8',
  } as any,
};

/** Manual completion with single contact */
export const ManualComplete: Story = {
  args: {
    source: 'manual',
    contacts: '1',
  } as any,
};

/** LinkedIn completion */
export const LinkedInComplete: Story = {
  args: {
    source: 'linkedin',
    contacts: '3',
    companies: '2',
    relationships: '3',
  } as any,
};
