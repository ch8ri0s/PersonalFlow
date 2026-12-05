// SPDX-License-Identifier: EUPL-1.2
/**
 * pflow must boot as a headless guest (`PERSONALFLOW_MCP=1`): no encryption
 * key writes, and no taking the writer lock from a running app.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { markHeadlessProcess } from '../../../src/cli/lib/headlessProcess';
import { resolveWriterHolder } from '../../../src/main/db/helpers/writer-lock-helpers';

const REPO_ROOT = path.resolve(__dirname, '../../..');

describe('markHeadlessProcess', () => {
  it('sets PERSONALFLOW_MCP=1', () => {
    const env: NodeJS.ProcessEnv = {};
    markHeadlessProcess(env);
    expect(env.PERSONALFLOW_MCP).toBe('1');
  });

  it("overrides a caller's value", () => {
    const env: NodeJS.ProcessEnv = { PERSONALFLOW_MCP: '0' };
    markHeadlessProcess(env);
    expect(env.PERSONALFLOW_MCP).toBe('1');
  });
});

describe('what the flag buys pflow', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is the mcp writer holder, which never takes a held lock', () => {
    vi.stubEnv('PERSONALFLOW_MCP', '');
    expect(resolveWriterHolder()).toBe('electron');

    vi.stubEnv('PERSONALFLOW_MCP', '1');
    expect(resolveWriterHolder()).toBe('mcp');
  });

  it('refuses to generate an encryption key', async () => {
    vi.stubEnv('PERSONALFLOW_MCP', '1');
    // The global test setup mocks this service; the refusal is in the real one.
    const { SecureStorageService } = await vi.importActual<
      typeof import('../../../src/services/SecureStorageService')
    >('../../../src/services/SecureStorageService');
    await expect(
      new SecureStorageService().generateEncryptionKey()
    ).rejects.toThrow(/cannot generate an encryption key/);
  });
});

describe('src/cli/index.ts import order', () => {
  it('marks the process headless before any other module loads', () => {
    // Load-bearing ordering: imports are evaluated in source order, and the
    // logger reads PERSONALFLOW_MCP at import time. An import sorter or a
    // careless edit would silently make pflow a key writer again.
    const source = fs.readFileSync(
      path.join(REPO_ROOT, 'src/cli/index.ts'),
      'utf8'
    );
    const imports = [...source.matchAll(/^import .*$/gm)].map((m) => m[0]);

    expect(imports.length).toBeGreaterThan(3);
    expect(imports[0]).toContain('headlessProcess.install');
    expect(imports[1]).toContain('stdioGuard.install');
  });

  it('the install module applies the mark to process.env', () => {
    const source = fs.readFileSync(
      path.join(REPO_ROOT, 'src/cli/lib/headlessProcess.install.ts'),
      'utf8'
    );
    expect(source).toContain('markHeadlessProcess(process.env)');
  });
});
