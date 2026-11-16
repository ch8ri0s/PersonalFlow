// SPDX-License-Identifier: EUPL-1.2
/**
 * scripts/sign-macos-app.cjs used to log a nested signing failure as a warning
 * and carry on. In packaging dry run 43474454047 (2026-11-13) every nested
 * library, framework and helper app failed with "no identity found", and the
 * hook still printed "Signed 4 frameworks and 4 helper apps". Only the final
 * app-bundle signature stopped the build, so a certificate that signs some
 * items and not others could have produced a broken app and a success log.
 *
 * These cases run the real hook code against a throwaway bundle layout, with
 * fake `codesign` and `security` executables. The hook calls both through
 * execFileSync, so no module mocking is involved.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const require_ = createRequire(import.meta.url);
const hook = require_('../../../scripts/sign-macos-app.cjs') as {
  resignApp: (
    appPath: string,
    options: { identity: string; entitlements: string; timestamp: string }
  ) => boolean;
  assertIdentityAvailable: (identity: string, security_bin?: string) => void;
};

const IDENTITY = 'ABCDEF0123456789ABCDEF0123456789ABCDEF01';
// The fake codesign fails for any target whose path contains this marker.
const FAIL_MARKER = 'CANNOT-SIGN';

const roots: string[] = [];
let original_path: string | undefined;
let fake_security = '';

function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  roots.push(dir);
  return dir;
}

function writeExecutable(file: string, body: string): void {
  fs.writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
}

/**
 * Put a fake `codesign` first on PATH, and write a fake `security` whose path
 * is passed to assertIdentityAvailable (the hook calls the real one by
 * absolute path).
 */
function installFakeTools(security_output: string): void {
  const bin = tempDir('pf-sign-bin-');
  writeExecutable(
    path.join(bin, 'codesign'),
    [
      'for arg in "$@"; do',
      '  case "$arg" in',
      `    *${FAIL_MARKER}*) echo "$arg: no identity found" >&2; exit 1 ;;`,
      '  esac',
      'done',
      'exit 0',
    ].join('\n')
  );
  fake_security = path.join(bin, 'security');
  writeExecutable(fake_security, `cat <<'EOF'\n${security_output}\nEOF`);
  process.env.PATH = `${bin}${path.delimiter}${original_path ?? ''}`;
}

/** A minimal .app layout: one framework, one helper app, one native module. */
function fakeApp(extra_files: string[] = []): string {
  const app = path.join(tempDir('pf-sign-app-'), 'PersonalFLOW.app');
  const frameworks = path.join(app, 'Contents/Frameworks');
  fs.mkdirSync(path.join(frameworks, 'Electron Framework.framework/Versions/A'), {
    recursive: true,
  });
  fs.mkdirSync(path.join(frameworks, 'PersonalFLOW Helper.app/Contents'), { recursive: true });
  fs.mkdirSync(path.join(app, 'Contents/Resources/native'), { recursive: true });
  fs.writeFileSync(path.join(app, 'Contents/Resources/native/driver.node'), '');
  for (const rel of extra_files) {
    const target = path.join(app, rel);
    if (rel.endsWith('/')) {
      fs.mkdirSync(target, { recursive: true });
    } else {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, '');
    }
  }
  return app;
}

const options = { identity: IDENTITY, entitlements: '/nonexistent.plist', timestamp: '' };

// The fakes are POSIX shell scripts; the hook itself only ever runs on macOS.
describe.skipIf(process.platform === 'win32')('sign-macos-app — nested signing failures', () => {
  beforeEach(() => {
    original_path = process.env.PATH;
    vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    installFakeTools(`  1) ${IDENTITY} "Developer ID Application: Example"`);
  });

  afterEach(() => {
    process.env.PATH = original_path;
    vi.restoreAllMocks();
    for (const root of roots.splice(0)) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('signs a bundle whose nested items all sign', () => {
    expect(hook.resignApp(fakeApp(), options)).toBe(true);
  });

  it('fails when a nested library cannot be signed, naming it', () => {
    const app = fakeApp([`Contents/Resources/native/${FAIL_MARKER}.dylib`]);

    expect(() => hook.resignApp(app, options)).toThrow(
      new RegExp(`1 nested item\\(s\\) could not be signed:[\\s\\S]*${FAIL_MARKER}\\.dylib`)
    );
  });

  it('fails when a nested framework cannot be signed, without logging success', () => {
    const log = vi.mocked(console.log);
    const app = fakeApp([`Contents/Frameworks/${FAIL_MARKER}.framework/Versions/A/`]);

    expect(() => hook.resignApp(app, options)).toThrow(/1 nested item\(s\) could not be signed/);
    expect(log.mock.calls.flat().join('\n')).not.toMatch(/Signed \d+ frameworks/);
  });

  it('fails when a helper app cannot be signed', () => {
    const app = fakeApp([`Contents/Frameworks/${FAIL_MARKER} Helper.app/Contents/`]);

    expect(() => hook.resignApp(app, options)).toThrow(/1 nested item\(s\) could not be signed/);
  });

  it('reports every failure, not only the first', () => {
    const app = fakeApp([
      `Contents/Resources/native/${FAIL_MARKER}-a.node`,
      `Contents/Resources/native/${FAIL_MARKER}-b.so`,
      `Contents/Frameworks/${FAIL_MARKER}.framework/Versions/A/`,
    ]);

    expect(() => hook.resignApp(app, options)).toThrow(/3 nested item\(s\) could not be signed/);
  });

  it('accepts an identity that the keychain search list holds', () => {
    expect(() => hook.assertIdentityAvailable(IDENTITY, fake_security)).not.toThrow();
    expect(() => hook.assertIdentityAvailable(IDENTITY.toLowerCase(), fake_security)).not.toThrow();
  });

  it('rejects an identity that no keychain holds, before any signing', () => {
    installFakeTools('     0 valid identities found');

    expect(() => hook.assertIdentityAvailable(IDENTITY, fake_security)).toThrow(
      new RegExp(`Signing identity ${IDENTITY} is not in any keychain`)
    );
  });
});
