import React from 'react';
import type { Preview } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../src/renderer/src/i18n/index';
import './tailwind.css';
import '../src/renderer/src/styles/storybook.css';

const preview: Preview = {
  parameters: {
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },

    a11y: {
      test: 'todo',
    },

    options: {
      storySort: (a, b) => {
        const order = [
          'Components',
          'UI',
          'Atoms',
          'Molecules',
          'Tables',
          'Navigation',
          'Panels',
          'Pages',
        ];

        const titleA = a.title.split('/');
        const titleB = b.title.split('/');

        // Compare top-level groups first
        const topA = order.indexOf(titleA[0]);
        const topB = order.indexOf(titleB[0]);
        if (topA !== topB)
          return (topA === -1 ? 999 : topA) - (topB === -1 ? 999 : topB);

        // Then compare the next segments
        const subA = order.indexOf(titleA[1]);
        const subB = order.indexOf(titleB[1]);
        if (subA !== subB)
          return (subA === -1 ? 999 : subA) - (subB === -1 ? 999 : subB);

        // Finally, fall back to alphabetical
        return a.title.localeCompare(b.title);
      },
    },
  },
};

export default preview;

export const decorators = [
  (Story: React.ComponentType) => (
    <MemoryRouter>
      <I18nextProvider i18n={i18n}>
        <Story />
      </I18nextProvider>
    </MemoryRouter>
  ),
];

// Provide safe mocks for Electron bridge in Storybook to avoid loading hangs
// while components attempt to access window.api.*
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const w = window as any;
if (!w.api) {
  w.api = new Proxy(
    {},
    {
      get: () => async () => ({ success: true, data: null }),
    }
  );
}

// Ensure a stable language for stories
i18n.changeLanguage('en').catch(() => {});
