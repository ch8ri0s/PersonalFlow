import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright Configuration for PersonalFlow CRM E2E Testing
 * @see https://playwright.dev/docs/test-configuration
 */
export default defineConfig({
  testDir: './tests/e2e',

  /* Maximum time one test can run for */
  timeout: 120 * 1000, // 120s: heavier graph build + cold Electron launch under CI cumulative load

  expect: {
    /**
     * Maximum time expect() should wait for the condition to be met
     */
    timeout: 10000, // Increased for slower CI environments

    /* Visual regression comparison settings */
    toHaveScreenshot: {
      threshold: 0.1, // Allow 10% pixel difference for anti-aliasing
      maxDiffPixelRatio: 0.01, // Allow 1% of pixels to differ
      animations: 'disabled', // Disable animations for consistent screenshots
    },
    toMatchSnapshot: {
      threshold: 0.1,
    },
  },

  /* Snapshot directory for visual regression baselines */
  snapshotDir: './tests/e2e/visual-baselines',
  snapshotPathTemplate: '{snapshotDir}/{testFileDir}/{testFileName}-{arg}{ext}',

  /* Run tests in files in parallel */
  fullyParallel: false, // Electron apps need sequential execution

  /* Fail the build on CI if you accidentally left test.only in the source code */
  forbidOnly: !!process.env.CI,

  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,

  /* Opt out of parallel tests on CI */
  workers: process.env.CI ? 1 : 1, // Electron apps need single worker

  /* Reporter to use. See https://playwright.dev/docs/test-reporters */
  reporter: [
    ['html', { outputFolder: 'tests/e2e-reports/html' }],
    ['json', { outputFile: 'tests/e2e-reports/results.json' }],
    ['junit', { outputFile: 'tests/e2e-reports/junit.xml' }],
    ['list'], // Console output
  ],

  /* Shared settings for all the projects below */
  use: {
    /* Maximum time each action such as `click()` can take */
    actionTimeout: 10000,

    /* Base URL to use in actions like `await page.goto('/')` */
    // baseURL: 'http://localhost:3003', // For web version testing

    /* Collect trace when retrying the failed test */
    trace: 'on-first-retry',

    /* Take screenshot on failure */
    screenshot: 'only-on-failure',

    /* Record video on failure */
    video: 'retain-on-failure',

    /* Viewport size */
    viewport: { width: 1280, height: 720 },
  },

  /* Configure projects for Electron testing */
  projects: [
    {
      name: 'electron',
      testDir: './tests/e2e',
      use: {
        // Electron-specific configuration
        // electronApplication.launch() configuration is in test files
      },
      testMatch: /.*\.(spec|smoke)\.ts/,
      testIgnore: ['**/_legacy/**'],
    },
    {
      name: 'chrome-extension',
      testDir: './tests/e2e-extension',
      timeout: 30 * 1000,
      use: {
        ...devices['Desktop Chrome'],
      },
      testMatch: /.*\.spec\.ts/,
    },

    // Uncomment to add web browser testing
    // {
    //   name: 'chromium',
    //   use: { ...devices['Desktop Chrome'] },
    //   testMatch: /.*\.web\.spec\.ts/,
    // },

    // {
    //   name: 'firefox',
    //   use: { ...devices['Desktop Firefox'] },
    //   testMatch: /.*\.web\.spec\.ts/,
    // },

    // {
    //   name: 'webkit',
    //   use: { ...devices['Desktop Safari'] },
    //   testMatch: /.*\.web\.spec\.ts/,
    // },
  ],

  /* Folder for test artifacts such as screenshots, videos, traces */
  outputDir: 'tests/e2e-results/',

  /* Global setup and teardown */
  // globalSetup: './tests/e2e/global-setup.ts',
  // globalTeardown: './tests/e2e/global-teardown.ts',

  /* Test match patterns */
  testMatch: ['**/*.spec.ts', '**/*.smoke.ts'],

  /* Test ignore patterns */
  testIgnore: [
    '**/node_modules/**',
    '**/dist/**',
    '**/dist-electron/**',
    '**/_legacy/**',
  ],
});
