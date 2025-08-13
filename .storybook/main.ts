import type { StorybookConfig } from '@storybook/react-vite';
import tailwind from '@tailwindcss/forms';

const config: StorybookConfig = {
  stories: [
    "../src/**/*.mdx",
    "../src/**/*.stories.@(js|jsx|mjs|ts|tsx)",
  ],
  addons: [
    "@chromatic-com/storybook",
    "@storybook/addon-docs",
    "@storybook/addon-onboarding",
    "@storybook/addon-a11y",
    "@storybook/addon-vitest",
  ],
  framework: {
    name: "@storybook/react-vite",
    options: {},
  },
  async viteFinal(config) {
    // Ensure PostCSS picks up project tailwind config
    config.css = config.css || {};
    config.css.postcss = {
      plugins: [
        require('tailwindcss')({ config: require.resolve('../tailwind.config.js') }),
        require('autoprefixer'),
      ],
    } as any;
    return config;
  },
};
export default config;