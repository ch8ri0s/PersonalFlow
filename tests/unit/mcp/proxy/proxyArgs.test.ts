// SPDX-License-Identifier: EUPL-1.2
/** Proxy launch arguments (Story 70.5). */
import { describe, it, expect } from 'vitest';
import { parseProxyArgs } from '../../../../src/mcp/proxy/proxyArgs';

describe('parseProxyArgs', () => {
  it('reads --descriptor, --host and --profile', () => {
    expect(
      parseProxyArgs([
        '--descriptor',
        '/ud/agent-ledger/descriptor.json',
        '--host',
        'codex-cli',
        '--profile',
        'slim',
      ])
    ).toEqual({
      ok: true,
      args: {
        descriptorPath: '/ud/agent-ledger/descriptor.json',
        host: 'codex-cli',
        profile: 'slim',
      },
    });
  });

  it('an old config (no --host, old flags) runs as legacy-unnamed, profile full', () => {
    expect(parseProxyArgs(['--db-path', '/x.db'])).toEqual({
      ok: true,
      args: { descriptorPath: null, host: 'legacy-unnamed', profile: 'full' },
    });
  });

  it('ignores the environment entirely', () => {
    const saved = process.env.PERSONALFLOW_DB_PATH;
    process.env.PERSONALFLOW_DB_PATH = '/env.db';
    try {
      const outcome = parseProxyArgs([]);
      expect(outcome).toEqual({
        ok: true,
        args: { descriptorPath: null, host: 'legacy-unnamed', profile: 'full' },
      });
    } finally {
      if (saved === undefined) delete process.env.PERSONALFLOW_DB_PATH;
      else process.env.PERSONALFLOW_DB_PATH = saved;
    }
  });

  it.each([
    [['--host', 'evil']],
    [['--host']],
    [['--host', '--profile', 'full']],
  ])('refuses an invalid --host %j (never legacy-unnamed)', (argv) => {
    const outcome = parseProxyArgs(argv);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.message).toContain('--host');
  });

  it('accepts the --flag=value form for all three flags', () => {
    expect(
      parseProxyArgs([
        '--descriptor=/ud/d.json',
        '--host=cursor',
        '--profile=slim',
      ])
    ).toEqual({
      ok: true,
      args: { descriptorPath: '/ud/d.json', host: 'cursor', profile: 'slim' },
    });
  });

  it.each([
    [['--host=evil'], '--host'],
    [['--host='], '--host'],
    [['--profile=max'], '--profile'],
    [['--descriptor='], '--descriptor'],
  ])('refuses an invalid equals-form value %j', (argv, flag) => {
    const outcome = parseProxyArgs(argv);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.message).toContain(flag);
  });

  it('refuses an invalid --profile', () => {
    const outcome = parseProxyArgs(['--profile', 'max']);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.message).toContain('--profile');
  });

  it('refuses --descriptor without a path', () => {
    const outcome = parseProxyArgs(['--descriptor']);
    expect(outcome.ok).toBe(false);
  });
});
