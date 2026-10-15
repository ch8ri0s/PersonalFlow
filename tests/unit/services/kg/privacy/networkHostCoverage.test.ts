// SPDX-License-Identifier: EUPL-1.2
/**
 * Host coverage ratchet.
 *
 * The allowlist is only a real guarantee while it keeps describing what the app
 * does. This test scans the source for hardcoded `https://` hosts and fails
 * when one is neither allowlisted nor explicitly exempted here — so adding an
 * integration forces a deliberate decision instead of silently re-opening the
 * gap the guards were built to close.
 *
 * A failure is not a bug report. It means: either add the host to
 * ALLOWED_DOMAINS with a justification, or exempt it below with a reason.
 *
 * Story 6-11 — docs/04-specification/patterns/network-allowlist-enforcement.md
 */
import { describe, it, expect, beforeAll, vi } from 'vitest';
import { verifyRequest } from '../../../../../src/services/kg/privacy/NetworkAllowlistService';

/**
 * Hosts that appear in source but are never fetched by the app.
 * Every entry needs a reason — that is the whole point of the exemption list.
 */
const NON_REQUEST_HOSTS: Record<string, string> = {
  // Handed to shell.openExternal() — opened in the user's own browser, which
  // never touches an Electron session.
  'ollama.com': 'external link (shell.openExternal)',
  'www.canirun.ai': 'external link (shell.openExternal)',
  'personalflow.com': 'external link (shell.openExternal)',
  'www.personalflow.ai': 'external link (shell.openExternal)',
  'x.com': 'external link (shell.openExternal)',

  // Reference URLs inside comments and JSDoc.
  'datatracker.ietf.org': 'RFC reference in a comment',
  'joinup.ec.europa.eu': 'EUPL licence reference',
  'componentdriven.org': 'documentation link',
  'storybook.js.org': 'documentation link',
  'react.i18next.com': 'documentation link',
  'moj-analytical-services.github.io': 'documentation link',
  'utelle.github.io': 'documentation link',

  // Placeholder and fixture data.
  'example.com': 'placeholder in sample/fixture data',
  'opik.example.com': 'placeholder endpoint in docs/tests',
  'acme.com': 'fixture company domain',
  'techco.com': 'fixture company domain',
  'techstart.com': 'fixture company domain',
  'testcorp.com': 'fixture company domain',
  'tech-inc.com': 'fixture company domain',
  'careers.oldco.com': 'fixture job-posting URL',
  'newsite.com': 'fixture company domain',
};

const HOST_PATTERN = /https:\/\/([a-zA-Z0-9.*-]+\.[a-z]{2,})/g;

describe('network host coverage', () => {
  // host -> first file it was seen in
  const hosts = new Map<string, string>();

  beforeAll(async () => {
    // fs and path are globally mocked in this project's vitest setup, so the
    // real modules must be imported explicitly — otherwise the scan silently
    // finds nothing and every assertion below passes vacuously.
    const fs = await vi.importActual<typeof import('node:fs')>('node:fs');
    const path = await vi.importActual<typeof import('node:path')>('node:path');
    const srcRoot = path.resolve(process.cwd(), 'src');

    const collect = (dir: string, found: string[] = []): string[] => {
      for (const entry of fs.readdirSync(dir)) {
        const full = path.join(dir, entry);
        if (fs.statSync(full).isDirectory()) {
          // Skip test trees, deps, and build output that can land under src/
          // (e.g. a mis-aimed electron-vite --outDir).
          if (
            entry === '__tests__' ||
            entry === 'node_modules' ||
            entry === 'dist' ||
            entry === 'dist-electron' ||
            entry.startsWith('dist-')
          ) {
            continue;
          }
          collect(full, found);
          continue;
        }
        // Plain .js counts: the Google Fonts / Font Awesome leak lived in
        // public/theme-init.js, and a .ts-only scan never saw it.
        if (!/\.(tsx?|[cm]?js)$/.test(entry)) continue;
        if (/\.(test|spec)\.(tsx?|[cm]?js)$/.test(entry)) continue;
        found.push(full);
      }
      return found;
    };

    for (const file of collect(srcRoot)) {
      for (const match of fs
        .readFileSync(file, 'utf-8')
        .matchAll(HOST_PATTERN)) {
        const host = match[1];
        if (!hosts.has(host))
          hosts.set(host, path.relative(process.cwd(), file));
      }
    }
  });

  it('finds hosts to check (guards against a broken scan)', () => {
    expect(hosts.size).toBeGreaterThan(10);
  });

  it('every hardcoded host is allowlisted or explicitly exempted', () => {
    const unaccounted = [...hosts.entries()]
      .filter(([host]) => !(host in NON_REQUEST_HOSTS))
      .filter(([host]) => !verifyRequest(`https://${host}`))
      .map(([host, file]) => `${host} (first seen in ${file})`);

    expect(unaccounted).toEqual([]);
  });

  it('every exemption carries a reason', () => {
    for (const [host, reason] of Object.entries(NON_REQUEST_HOSTS)) {
      expect(reason, `exemption for ${host}`).toBeTruthy();
    }
  });
});
