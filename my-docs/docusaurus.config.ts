import { themes as prismThemes } from 'prism-react-renderer';
import type { Config } from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

const config: Config = {
  title: 'PersonalFlow CRM',
  tagline:
    'Privacy-focused desktop CRM for professionals who value data sovereignty',
  favicon: 'img/favicon.ico',

  // Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
  future: {
    v4: true, // Improve compatibility with the upcoming Docusaurus v4
  },

  // Set the production url of your site here
  url: 'https://personalflow-docs.example.com',
  // Set the /<baseUrl>/ pathname under which your site is served
  // For GitHub pages deployment, it is often '/<projectName>/'
  baseUrl: '/',

  // GitHub pages deployment config.
  // If you aren't using GitHub pages, you don't need these.
  organizationName: 'personalflow', // Usually your GitHub org/user name.
  projectName: 'personalflow-crm', // Usually your repo name.

  onBrokenLinks: 'warn', // Set to 'throw' after content migration is complete
  onBrokenMarkdownLinks: 'warn',

  // Even if you don't use internationalization, you can use this field to set
  // useful metadata like html lang. For example, if your site is Chinese, you
  // may want to replace "en" with "zh-Hans".
  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
          // Remove edit links for now since this is internal documentation
          editUrl: undefined,
        },
        blog: false, // Disable blog feature for this documentation site
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  themeConfig: {
    // Replace with your project's social card
    image: 'img/personalflow-social-card.jpg',
    navbar: {
      title: 'PersonalFlow CRM',
      logo: {
        alt: 'PersonalFlow Logo',
        src: 'img/logo.svg',
      },
      items: [
        {
          type: 'docSidebar',
          sidebarId: 'defaultSidebar',
          position: 'left',
          label: 'Documentation',
        },
        {
          href: 'https://github.com/personalflow/personalflow-crm',
          label: 'GitHub',
          position: 'right',
        },
      ],
    },
    footer: {
      style: 'dark',
      links: [
        {
          title: 'Documentation',
          items: [
            {
              label: 'Product Vision',
              to: '/docs/vision/product-vision',
            },
            {
              label: 'Start Here',
              to: '/docs/start-here',
            },
          ],
        },
        {
          title: 'Development',
          items: [
            {
              label: 'User Stories',
              to: '/docs/epics-roadmap/user-stories',
            },
            {
              label: 'Technical Specs',
              to: '/docs/specification/overview',
            },
            {
              label: 'Implementation Guides',
              to: '/docs/implementation/overview',
            },
          ],
        },
        {
          title: 'Project',
          items: [
            {
              label: 'GitHub Repository',
              href: 'https://github.com/personalflow/personalflow-crm',
            },
            {
              label: 'License',
              to: '/docs/license',
            },
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} PersonalFlow CRM. Privacy-focused CRM for professionals.`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
