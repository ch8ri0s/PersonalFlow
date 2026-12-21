// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { Route, Routes } from 'react-router-dom';
import { Welcome } from '../../Welcome';
import { OnboardingFrame } from '../frame/OnboardingFrame';
import { resetWaysInSession, setWayInState } from '../step1/waysInSession';

type Platform = 'darwin' | 'win32';

/** Sets the preload platform the ways in are filtered by (`isMac()`). */
const withPlatform = (platform: Platform) => (Story: React.FC) => {
  (window as { electron?: { platform: string } }).electron = { platform };
  return <Story />;
};

/**
 * Step 1 inside the onboarding frame (Stories 93.1, 93.3); the preview
 * supplies the router. The preview's IPC mock has no contact total, so the
 * footer shows Skip.
 */
const meta: Meta<typeof Welcome> = {
  title: 'Pages/Onboarding/Welcome',
  component: Welcome,
  parameters: {
    layout: 'fullscreen',
  },
  decorators: [
    (Story) => (
      <Routes>
        <Route element={<OnboardingFrame />}>
          <Route path="*" element={<Story />} />
        </Route>
      </Routes>
    ),
  ],
};

export default meta;
type Story = StoryObj<typeof Welcome>;

/** macOS: Apple Contacts, Import a file, Create a contact. */
export const Default: Story = {
  decorators: [
    withPlatform('darwin'),
    (Story) => {
      resetWaysInSession();
      return <Story />;
    },
  ],
};

/** Windows / Linux: no Apple row; the import row points at exporting first. */
export const Windows: Story = {
  decorators: [
    withPlatform('win32'),
    (Story) => {
      resetWaysInSession();
      return <Story />;
    },
  ],
};

/** Back to step 1 after creating a contact this session: that row stays Done. */
export const CreateContactDone: Story = {
  decorators: [
    withPlatform('darwin'),
    (Story) => {
      resetWaysInSession();
      setWayInState('createContact', {
        state: 'done',
        status: { words: '1 contact added' },
      });
      return <Story />;
    },
  ],
};
