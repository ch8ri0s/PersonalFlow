// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * Outlook plugin boundary — Story 54.1 (strict boundary, owner decision 1).
 *
 * Stricter than the repo-wide ESLint plugin rule (which exempts relative and
 * type-only imports):
 *
 * (a) every import / re-export specifier in `src/plugins/outlook/**`, relative
 *     ones resolved, stays inside an explicit allow-list — and NOTHING
 *     resolves into `src/services/**` or `src/repositories/**`, type-only
 *     imports included;
 * (b) no Exchange Web Services / legacy Outlook REST host anywhere in `src/`;
 * (c) the only hosts in URL literals in the outlook tree (any scheme case,
 *     http or https, or protocol-relative) are the identity platform and
 *     Microsoft Graph — URLs assembled at runtime are out of static reach;
 * (d) the public-client flow never references a client secret or a contacts
 *     write scope.
 *
 * The checker functions are exercised against negative controls first so the
 * gate cannot pass vacuously.
 */
import { describe, it, expect } from 'vitest';
import { dirname, extname, join, relative, resolve, sep } from 'path';
import { walkFiles } from '../../architecture/_helpers/walkFiles';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('fs') as typeof import('fs');

const ROOT = process.cwd();
const SRC_DIR = join(ROOT, 'src');
const PLUGIN_DIR = join(ROOT, 'src/plugins/outlook');
const SPDX = '// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial';

const ALLOWED_PREFIXES = [
  'src/plugins/outlook/',
  'src/plugins/core/',
  'src/plugins/oauth-core/',
  'src/shared/',
];
const ALLOWED_EXACT = new Set([
  'src/utils/logger',
  'src/utils/ServiceResultBuilder',
]);
const ALLOWED_PACKAGES = new Set(['zod']);
/** Hard ban, independent of the allow-list above. */
const FORBIDDEN_TARGET_PREFIXES = ['src/services/', 'src/repositories/'];

const ALLOWED_HOSTS = new Set([
  'login.microsoftonline.com',
  'graph.microsoft.com',
]);

// Built from fragments so this test file itself never matches its own scan.
/** (b) — banned anywhere under `src/`. */
const LEGACY_HOST_LITERALS = [
  ['outlook.office.com', '/api'].join(''),
  ['outlook.office365', '.com'].join(''),
  ['Exchange', '.asmx'].join(''),
];
const LEGACY_HOST_PATTERNS = [
  new RegExp(String.raw`\bE` + 'WS' + String.raw`\b`),
];
/** (d) — banned in the outlook tree. */
const SECRET_OR_WRITE_LITERALS = [
  ['client', '_secret'].join(''),
  ['Contacts.Read', 'Write'].join(''),
];

/** Text files scanned for (b); binaries (fonts, images, .node) are skipped. */
const TEXT_EXTENSIONS = new Set([
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.cjs',
  '.mjs',
  '.json',
  '.md',
  '.css',
  '.html',
  '.svg',
  '.swift',
  '.sh',
  '.plist',
  '.txt',
]);
const SKIPPED_DIRS = [`${sep}node_modules${sep}`, `${sep}.build${sep}`];

function importSpecifiers(source: string): string[] {
  const patterns = [
    /\bfrom\s*['"]([^'"]+)['"]/g,
    /\bimport\s*['"]([^'"]+)['"]/g,
    /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  const specs: string[] = [];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern)) specs.push(match[1]);
  }
  return specs;
}

/** Repo-relative, extension-less module id for a relative specifier. */
function resolveRelative(fromFile: string, spec: string): string {
  const abs = resolve(dirname(fromFile), spec);
  return relative(ROOT, abs)
    .split(sep)
    .join('/')
    .replace(/\.(js|ts)$/, '')
    .replace(/\/index$/, '');
}

function importViolations(fromFile: string, source: string): string[] {
  const violations: string[] = [];
  for (const spec of importSpecifiers(source)) {
    if (!spec.startsWith('.')) {
      if (!ALLOWED_PACKAGES.has(spec)) violations.push(spec);
      continue;
    }
    const target = resolveRelative(fromFile, spec);
    const banned = FORBIDDEN_TARGET_PREFIXES.some((prefix) =>
      `${target}/`.startsWith(prefix)
    );
    const allowed =
      !banned &&
      (ALLOWED_EXACT.has(target) ||
        ALLOWED_PREFIXES.some((prefix) => `${target}/`.startsWith(prefix)));
    if (!allowed) violations.push(`${spec} -> ${target}`);
  }
  return violations;
}

function legacyHostViolations(source: string): string[] {
  const violations: string[] = [];
  for (const literal of LEGACY_HOST_LITERALS) {
    if (source.includes(literal)) violations.push(literal);
  }
  for (const pattern of LEGACY_HOST_PATTERNS) {
    if (pattern.test(source)) violations.push(String(pattern));
  }
  return violations;
}

/**
 * URL literals in any scheme case — `http://`, `https://`, or protocol-relative
 * `//host` right after an opening quote/backtick (so `//` line comments never
 * match). Hosts are compared lower-cased.
 */
const URL_HOST_PATTERN = /(?:\bhttps?:|['"`])\/\/([A-Za-z0-9.-]+)/gi;

function hostViolations(source: string): string[] {
  const violations: string[] = [];
  for (const match of source.matchAll(URL_HOST_PATTERN)) {
    const host = match[1].toLowerCase();
    if (!ALLOWED_HOSTS.has(host)) violations.push(`host ${host}`);
  }
  return violations;
}

function secretOrWriteViolations(source: string): string[] {
  return SECRET_OR_WRITE_LITERALS.filter((literal) => source.includes(literal));
}

const pluginFiles = walkFiles(PLUGIN_DIR, (name) => name.endsWith('.ts')).map(
  (file) => ({
    file,
    rel: relative(ROOT, file),
    source: fs.readFileSync(file, 'utf-8'),
  })
);

const srcTextFiles = walkFiles(SRC_DIR, (name) =>
  TEXT_EXTENSIONS.has(extname(name))
).filter((file) => !SKIPPED_DIRS.some((dir) => file.includes(dir)));

describe('outlook boundary — checker self-test (negative controls)', () => {
  const fakeFile = join(PLUGIN_DIR, 'services/oauth/fake.ts');
  const fakeRootFile = join(PLUGIN_DIR, 'fake.ts');

  it.each([
    "import { shell } from 'electron';",
    "import { x } from '../../../gmail/services/oauth/gmailOAuthHelpers';",
    "import { y } from '../../../calendar/index';",
    "import { OAuthRedirectHandler } from '../../../../electron/oauth/OAuthRedirectHandler';",
    "import { getMainWindow } from '../../../../electron/windowManager';",
    "import type { EntityService } from '../../../../services/kg/EntityService.types';",
    "import { SyncEngine } from '../../../../services/kg/sync/SyncEngine';",
    "import { BaseDataConnector } from '../../../../services/kg/integrations/connectors/BaseDataConnector';",
    "import type { IDataConnector } from '../../../../services/kg/integrations/connectors/types';",
    "export type { Entity } from '../../../../services/kg/EntityService.types';",
    "const m = await import('../../../../repositories/AISuggestionRepository');",
    "import type { X } from '../../../../repositories/ContactRepository';",
    "import { classifyConsentAccess } from '../../../../services/kg/privacy/consentInterlock';",
    "import { z } from '../../../../utils/modernErrorHandling';",
    "import '@azure/msal-node';",
    "import { Client } from '@microsoft/microsoft-graph-client';",
  ])('flags %s', (line) => {
    expect(importViolations(fakeFile, line)).not.toEqual([]);
  });

  it.each([
    "import { a } from '../../services/kg/privacy/ConsentService';",
    "import type { B } from '../../services/kg/EntityService.types';",
    "import type { C } from '../../repositories/AISuggestionRepository';",
  ])(
    'flags the plugin-root relative services/repositories import %s',
    (line) => {
      expect(importViolations(fakeRootFile, line)).not.toEqual([]);
    }
  );

  it.each([
    "import { logger } from '../../../../utils/logger';",
    "import type { ServiceResult } from '../../../../utils/ServiceResultBuilder';",
    "import { buildAuthUrl } from '../../../oauth-core/oauthHttp';",
    "import type { PluginContext } from '../../../core/types';",
    "import { createActivationConsentGate } from '../../../core/activationConsent';",
    "import { OUTLOOK_OAUTH_COMPLETED_EVENT } from '../../../../shared/ipcChannelAllowlist';",
    "import { z } from 'zod';",
    "import { a } from './outlookOAuthHelpers';",
  ])('allows %s', (line) => {
    expect(importViolations(fakeFile, line)).toEqual([]);
  });

  it('flags legacy Outlook hosts', () => {
    for (const literal of LEGACY_HOST_LITERALS) {
      expect(legacyHostViolations(`const x = '${literal}';`)).not.toEqual([]);
    }
    expect(legacyHostViolations('// talks to E' + 'WS directly')).not.toEqual(
      []
    );
    expect(legacyHostViolations('const NEWS = 1; // views')).toEqual([]);
  });

  it('flags non-Graph hosts and accepts the identity platform + Graph', () => {
    expect(hostViolations("fetch('https://evil.example.com/x')")).toEqual([
      'host evil.example.com',
    ]);
    expect(
      hostViolations(
        "const a = 'https://login.microsoftonline.com/common'; const b = 'https://graph.microsoft.com/v1.0/me';"
      )
    ).toEqual([]);
  });

  it.each([
    ['plain http', "fetch('http://evil.example.com/x')"],
    ['protocol-relative', 'fetch(`//evil.example.com/x`)'],
    ['upper-case scheme', "const u = 'HTTPS://evil.example.com';"],
    ['upper-case host', "const u = 'https://EVIL.example.com';"],
  ])('flags a non-Graph host in a URL literal (%s)', (_kind, line) => {
    expect(hostViolations(line)).toEqual(['host evil.example.com']);
  });

  it('accepts upper-case allowed hosts and ignores line comments', () => {
    expect(
      hostViolations("const a = 'HTTPS://Graph.Microsoft.com/v1.0/me';")
    ).toEqual([]);
    expect(
      hostViolations('//eslint-disable-next-line\n// comment\nconst a = 1;')
    ).toEqual([]);
  });

  it('flags a client secret and a contacts write scope', () => {
    for (const literal of SECRET_OR_WRITE_LITERALS) {
      expect(secretOrWriteViolations(`const x = '${literal}';`)).toEqual([
        literal,
      ]);
    }
    expect(secretOrWriteViolations("const s = 'Contacts.Read';")).toEqual([]);
  });
});

describe('outlook boundary — src/plugins/outlook/**', () => {
  it('scans the whole plugin tree', () => {
    const rels = pluginFiles.map((f) => f.rel.split(sep).join('/'));
    expect(rels).toEqual(
      expect.arrayContaining([
        'src/plugins/outlook/index.ts',
        'src/plugins/outlook/OutlookConnector.ts',
        'src/plugins/outlook/handlers/outlookHandlers.ts',
        'src/plugins/outlook/services/oauth/OutlookOAuthService.ts',
        'src/plugins/outlook/services/oauth/outlookOAuthHelpers.ts',
      ])
    );
  });

  it.each(pluginFiles.map((f) => [f.rel, f] as const))(
    '%s starts with the commercial SPDX header',
    (_rel, f) => {
      expect(f.source.split('\n')[0]).toBe(SPDX);
    }
  );

  it.each(pluginFiles.map((f) => [f.rel, f] as const))(
    '%s imports only from the allow-list (nothing in src/services or src/repositories)',
    (_rel, f) => {
      expect(importViolations(f.file, f.source)).toEqual([]);
    }
  );

  it.each(pluginFiles.map((f) => [f.rel, f] as const))(
    '%s references only identity-platform / Graph hosts',
    (_rel, f) => {
      expect(hostViolations(f.source)).toEqual([]);
    }
  );

  it.each(pluginFiles.map((f) => [f.rel, f] as const))(
    '%s references no client secret and no contacts write scope',
    (_rel, f) => {
      expect(secretOrWriteViolations(f.source)).toEqual([]);
    }
  );
});

describe('outlook boundary — .env.example app-registration guidance', () => {
  const envExample = fs.readFileSync(join(ROOT, '.env.example'), 'utf-8');
  const redirectHandlerSource = fs.readFileSync(
    join(ROOT, 'src/electron/oauth/OAuthRedirectHandler.ts'),
    'utf-8'
  );

  it('documents the loopback redirect URI with the path the host serves', () => {
    // Entra ignores the port on loopback redirect URIs but matches the path,
    // so a registration without it fails with AADSTS50011.
    const servedPath = /url\.pathname !== '([^']+)'/.exec(
      redirectHandlerSource
    )?.[1];
    expect(servedPath).toBe('/callback');
    expect(envExample).toContain(`http://127.0.0.1${servedPath}`);
  });
});

describe('outlook boundary — no legacy Outlook host anywhere in src/**', () => {
  it('scans a non-trivial source tree', () => {
    expect(srcTextFiles.length).toBeGreaterThan(1000);
  });

  it('finds no EWS / Outlook-REST host in any src file', () => {
    const offenders = srcTextFiles.flatMap((file) =>
      legacyHostViolations(fs.readFileSync(file, 'utf-8')).map(
        (violation) => `${relative(ROOT, file)}: ${violation}`
      )
    );
    expect(offenders).toEqual([]);
  });
});
