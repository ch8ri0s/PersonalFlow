import type { StorybookConfig } from '@storybook/react-vite';
import tailwindPostcss from '@tailwindcss/postcss';
import autoprefixer from 'autoprefixer';

const config: StorybookConfig = {
  stories: ['../src/**/*.mdx', '../src/**/*.stories.@(js|jsx|mjs|ts|tsx)'],
  addons: [
    '@chromatic-com/storybook',
    '@storybook/addon-docs',
    '@storybook/addon-onboarding',
    '@storybook/addon-a11y',
    '@storybook/addon-vitest',
  ],
  framework: {
    name: '@storybook/react-vite',
    options: {},
  },
  async viteFinal(config) {
    // Ensure PostCSS picks up Tailwind v4 plugin
    config.css = config.css || {};
    config.css.postcss = {
      plugins: [tailwindPostcss, autoprefixer],
    } as any;

    // Allow accessing Storybook from LAN
    config.server = {
      ...(config.server || {}),
      host: '0.0.0.0',
    } as any;

    return config;
  },
};
export default config;
