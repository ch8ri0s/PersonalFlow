// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Playwright fixtures for the Chrome-extension e2e suite.
 *
 * Launches a persistent Chromium context with the test-built LinkedIn
 * extension loaded, exposes the extension id and service worker, routes the
 * fixture Voyager/profile HTTP calls, and owns the per-test server harness.
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  test as base,
  chromium,
  type BrowserContext,
  type Worker,
} from '@playwright/test';

import { buildTestExtension } from '../helpers/build-extension';
import {
  startLinkedinTestServer,
  type LinkedinServerHarness,
} from '../helpers/linkedin-server-harness';

interface ExtensionFixtures {
  extensionContext: BrowserContext;
  extensionId: string;
  serviceWorker: Worker;
  harness: LinkedinServerHarness;
}

const FIXTURE_DIR = resolve(
  fileURLToPath(new URL('.', import.meta.url)),
  'linkedin-profile'
);

const PRIMARY_PROFILE_HTML = readFileSync(
  resolve(FIXTURE_DIR, 'profile.html'),
  'utf-8'
);
const SECOND_PROFILE_HTML = readFileSync(
  resolve(FIXTURE_DIR, 'second-profile.html'),
  'utf-8'
);
const PRIMARY_VOYAGER_BODY = readFileSync(
  resolve(FIXTURE_DIR, 'voyager-response.json'),
  'utf-8'
);
const SECOND_VOYAGER_BODY = readFileSync(
  resolve(FIXTURE_DIR, 'second-voyager.json'),
  'utf-8'
);

/**
 * Fixture profile URLs the tests navigate to. Each URL matches the
 * test-build manifest patch for http://localhost/in/*.
 */
export const FIXTURE_URLS = {
  primary: 'http://localhost/in/ada-lovelace/',
  second: 'http://localhost/in/ada-lovelace-alt/',
};

export const test = base.extend<ExtensionFixtures>({
  // Per-test harness: fresh KG + HTTP server on an ephemeral port.
  harness: async ({}, use) => {
    const harness = await startLinkedinTestServer();
    try {
      await use(harness);
    } finally {
      await harness.teardown();
    }
  },

  extensionContext: async ({ harness }, use) => {
    const { buildPath } = buildTestExtension();
    const userDataDir = mkdtempSync(join(tmpdir(), 'pf-ext-e2e-'));
    const context = await chromium.launchPersistentContext(userDataDir, {
      headless: false, // MV3 extensions require a headed Chromium
      args: [
        `--disable-extensions-except=${buildPath}`,
        `--load-extension=${buildPath}`,
        '--no-first-run',
        '--no-default-browser-check',
        ...(process.env.CI ? ['--no-sandbox'] : []),
      ],
    });

    // Serve fixture profile pages under http://localhost/in/<slug>
    // Order matters: register the more-specific match first.
    await context.route(
      'http://localhost/in/ada-lovelace-alt/',
      async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'text/html; charset=utf-8',
          body: SECOND_PROFILE_HTML,
        });
      }
    );
    await context.route('http://localhost/in/ada-lovelace/', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: PRIMARY_PROFILE_HTML,
      });
    });

    // Fulfill the fake Voyager calls the fixture HTML emits. The slug in
    // the query string picks which response body.
    await context.route(
      '**/voyager/api/identity/dash/profiles*',
      async (route) => {
        const slug =
          new URL(route.request().url()).searchParams.get('memberIdentity') ??
          '';
        const body = slug.includes('alt')
          ? SECOND_VOYAGER_BODY
          : PRIMARY_VOYAGER_BODY;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body,
        });
      }
    );

    // Wait for the service worker to boot so we can talk to it before the
    // first test action.
    let [worker] = context.serviceWorkers();
    if (!worker) {
      worker = await context.waitForEvent('serviceworker');
    }

    // Seed chrome.storage.local with the ephemeral server port and the
    // session auth token. The api-client normally discovers the port by
    // probing 8080–8082; we short-circuit that because the harness listens
    // on an OS-assigned port.
    await worker.evaluate(
      async ({ port, token }: { port: number; token: string }) => {
        const chromeApi = (globalThis as any).chrome;
        await chromeApi.storage.local.set({
          pf_port: port,
          pf_auth_token: token,
        });
      },
      { port: harness.port, token: harness.token }
    );

    try {
      await use(context);
    } finally {
      await context.close();
      rmSync(userDataDir, { recursive: true, force: true });
    }
  },

  serviceWorker: async ({ extensionContext }, use) => {
    let [worker] = extensionContext.serviceWorkers();
    if (!worker) {
      worker = await extensionContext.waitForEvent('serviceworker');
    }
    await use(worker);
  },

  extensionId: async ({ serviceWorker }, use) => {
    const id = new URL(serviceWorker.url()).host;
    await use(id);
  },
});

export const expect = test.expect;
