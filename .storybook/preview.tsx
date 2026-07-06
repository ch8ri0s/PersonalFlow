import React from 'react';
import type { Preview } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router-dom';
import { I18nextProvider } from 'react-i18next';
import i18n from '../src/renderer/src/i18n/index';
import './tailwind.css';
import '../src/renderer/src/styles/storybook.css';

const preview: Preview = {
  globalTypes: {
    theme: {
      description: 'Toggle light/dark mode',
      toolbar: {
        title: 'Theme',
        icon: 'mirror',
        items: [
          { value: 'light', title: 'Light', icon: 'sun' },
          { value: 'dark', title: 'Dark', icon: 'moon' },
        ],
        dynamicTitle: true,
      },
    },
  },
  initialGlobals: {
    theme: 'light',
  },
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
          'Design System',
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
  (Story: React.ComponentType, context: { globals: { theme?: string } }) => {
    const isDark = context.globals.theme === 'dark';
    React.useEffect(() => {
      document.documentElement.classList.toggle('dark', isDark);
      document.documentElement.setAttribute(
        'data-theme',
        isDark ? 'dark' : 'light'
      );
    }, [isDark]);

    return (
      <MemoryRouter>
        <I18nextProvider i18n={i18n}>
          <div
            className={isDark ? 'dark' : ''}
            style={
              isDark
                ? {
                    background: '#0C1420',
                    color: '#E8EBEF',
                    minHeight: '100vh',
                  }
                : undefined
            }
          >
            <Story />
          </div>
        </I18nextProvider>
      </MemoryRouter>
    );
  },
];

// Provide safe mocks for Electron bridge in Storybook to avoid loading hangs
// while components attempt to access window.api.* and window.kg.*

const w = window as any;
if (!w.api) {
  w.api = new Proxy(
    {},
    {
      get: () => async () => ({ success: true, data: null }),
    }
  );
}

// Deep mock for window.kg (IPC bridge used by hooks and pages)
const kgProxy = (): any =>
  new Proxy(() => {}, {
    get: (_target, prop) => {
      // Special: gmailScan.onProgress returns an unsubscribe function
      if (prop === 'onProgress' || prop === 'on') return () => () => {};
      // Special: gmailScan.start / createSuggestions return success
      if (prop === 'start' || prop === 'createSuggestions')
        return async () => ({
          success: true,
          data: { contacts_found: 5, companies_found: 2 },
        });
      // Nested namespace (user, workflow, gmailScan, etc.)
      return kgProxy();
    },
    apply: () =>
      Promise.resolve({ success: true, data: { completed: false, step: 0 } }),
  });

if (!w.kg) {
  w.kg = kgProxy();
}

// Ensure a stable language for stories
i18n.changeLanguage('en').catch(() => {});
