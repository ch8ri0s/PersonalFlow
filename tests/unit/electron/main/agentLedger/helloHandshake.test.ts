// SPDX-License-Identifier: EUPL-1.2
/**
 * Pure pieces of the ledger `hello` and its audit coalescing — Story 70.1.
 */
import { describe, it, expect, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  HELLO_FRESHNESS_MS,
  NonceLedger,
  computeLedgerProof,
  computeProxyProof,
  generateNonce,
  proofsMatch,
  validateHelloStart,
  verifyHelloProof,
} from '../../../../../src/electron/main/agentLedger/helloHandshake';
import { RefusalCoalescer } from '../../../../../src/electron/main/agentLedger/refusalCoalescer';
import { LedgerAuditor } from '../../../../../src/electron/main/agentLedger/ledgerAudit';
import {
  fitsSunPath,
  sunPathLimit,
} from '../../../../../src/electron/main/ipcSocket/socketEndpoint';
import { paths } from '../../../../../src/config/applicationPaths';
import { resolveLedgerEndpoint } from '../../../../../src/electron/main/agentLedger/endpointPath';

vi.unmock('fs');

vi.mock('../../../../../src/utils/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const KEY = Buffer.alloc(32, 1);

function start(nonces: NonceLedger) {
  const outcome = validateHelloStart(
    {
      protocol: 1,
      host: 'cursor',
      profile: 'slim',
      client_nonce: generateNonce(),
    },
    nonces
  );
  if (!outcome.ok) throw new Error('unexpected refusal');
  return outcome.hello;
}

describe('hello handshake', () => {
  it('nonces are 32 CSPRNG bytes and unique', () => {
    const nonces = new Set(Array.from({ length: 100 }, generateNonce));
    expect(nonces.size).toBe(100);
    for (const nonce of nonces)
      expect(Buffer.from(nonce, 'hex')).toHaveLength(32);
  });

  it('ledger and proxy proofs are domain-separated', () => {
    const a = generateNonce();
    const b = generateNonce();
    expect(computeLedgerProof(KEY, a, b)).not.toBe(
      computeProxyProof(KEY, b, a)
    );
  });

  it('proofsMatch rejects a different length without throwing', () => {
    expect(proofsMatch('abcd', 'abc')).toBe(false);
    expect(proofsMatch('abcd', 'abcd')).toBe(true);
  });

  it('refuses an answer after the freshness window', () => {
    const nonces = new NonceLedger();
    const hello = start(nonces);
    const challenge = { server_nonce: generateNonce(), issued_at: 0 };
    const outcome = verifyHelloProof({
      params: {
        server_nonce: challenge.server_nonce,
        proxy_proof: computeProxyProof(
          KEY,
          challenge.server_nonce,
          hello.client_nonce
        ),
      },
      key: KEY,
      hello,
      challenge,
      nonces,
      now: HELLO_FRESHNESS_MS + 1,
      freshness_ms: HELLO_FRESHNESS_MS,
    });
    expect(outcome).toEqual({ ok: false, reason: 'expired' });
  });

  it('refuses a server nonce that was never issued as a mismatch', () => {
    const nonces = new NonceLedger();
    const hello = start(nonces);
    const outcome = verifyHelloProof({
      params: { server_nonce: generateNonce(), proxy_proof: 'x' },
      key: KEY,
      hello,
      challenge: { server_nonce: generateNonce(), issued_at: 0 },
      nonces,
      now: 1,
      freshness_ms: HELLO_FRESHNESS_MS,
    });
    expect(outcome).toEqual({ ok: false, reason: 'nonce_mismatch' });
  });

  it('refuses a malformed proof frame', () => {
    const nonces = new NonceLedger();
    const outcome = verifyHelloProof({
      params: { proxy_proof: 1 },
      key: KEY,
      hello: start(nonces),
      challenge: { server_nonce: generateNonce(), issued_at: 0 },
      nonces,
      now: 1,
      freshness_ms: HELLO_FRESHNESS_MS,
    });
    expect(outcome).toEqual({ ok: false, reason: 'invalid_frame' });
  });

  it('refuses a start frame of the wrong shape', () => {
    expect(validateHelloStart({ protocol: '1' }, new NonceLedger())).toEqual({
      ok: false,
      reason: 'invalid_frame',
      host_id: null,
    });
  });

  it('prunes consumed nonces past twice the freshness window', () => {
    let now = 0;
    const nonces = new NonceLedger(() => now);
    nonces.consume('a');
    now = 3 * HELLO_FRESHNESS_MS;
    nonces.consume('b');
    expect(nonces.has('a')).toBe(false);
    expect(nonces.has('b')).toBe(true);
  });
});

describe('RefusalCoalescer', () => {
  function manualScheduler() {
    const timers: Array<{ run: () => void; cancelled: boolean }> = [];
    const schedule = (run: () => void) => {
      const timer = { run, cancelled: false };
      timers.push(timer);
      return () => {
        timer.cancelled = true;
      };
    };
    const fire = () =>
      timers.splice(0).forEach((timer) => !timer.cancelled && timer.run());
    return { schedule, fire, timers };
  }

  it('records the first refusal per (host, reason) per window', () => {
    let now = 0;
    const onSummary = vi.fn();
    const { schedule } = manualScheduler();
    const coalescer = new RefusalCoalescer({
      onSummary,
      now: () => now,
      schedule,
    });
    expect(coalescer.admit('cursor', 'bad_proof')).toBe(true);
    expect(coalescer.admit('cursor', 'bad_proof')).toBe(false);
    expect(coalescer.admit('cursor', 'replayed')).toBe(true);
    expect(coalescer.admit(null, 'bad_proof')).toBe(true);
    now = 10_000;
    expect(coalescer.admit('cursor', 'replayed')).toBe(true);
  });

  it('emits the suppressed count when the window expires, even if the burst stops', () => {
    let now = 0;
    const onSummary = vi.fn();
    const { schedule, fire, timers } = manualScheduler();
    const coalescer = new RefusalCoalescer({
      onSummary,
      now: () => now,
      schedule,
    });
    coalescer.admit('cursor', 'bad_proof');
    now = 1000;
    coalescer.admit('cursor', 'bad_proof');
    coalescer.admit('cursor', 'bad_proof');
    expect(timers).toHaveLength(1);
    expect(onSummary).not.toHaveBeenCalled();

    fire();
    expect(onSummary).toHaveBeenCalledWith({
      host: 'cursor',
      reason: 'bad_proof',
      suppressed: 2,
    });
    // The window closed: the next refusal is recorded again.
    expect(coalescer.admit('cursor', 'bad_proof')).toBe(true);
  });

  it('flushAll emits every pending summary once', () => {
    const onSummary = vi.fn();
    const { schedule, fire } = manualScheduler();
    const coalescer = new RefusalCoalescer({
      onSummary,
      now: () => 0,
      schedule,
    });
    coalescer.admit('cursor', 'bad_proof');
    coalescer.admit('cursor', 'bad_proof');
    coalescer.admit(null, 'not_hello');
    coalescer.flushAll();
    fire();
    expect(onSummary).toHaveBeenCalledTimes(1);
    expect(onSummary).toHaveBeenCalledWith({
      host: 'cursor',
      reason: 'bad_proof',
      suppressed: 1,
    });
  });

  it('closes an expired window on the next refusal if its timer has not run', () => {
    let now = 0;
    const onSummary = vi.fn();
    const coalescer = new RefusalCoalescer({
      onSummary,
      now: () => now,
      schedule: () => () => undefined,
    });
    coalescer.admit('cursor', 'bad_proof');
    coalescer.admit('cursor', 'bad_proof');
    now = 10_000;
    expect(coalescer.admit('cursor', 'bad_proof')).toBe(true);
    expect(onSummary).toHaveBeenCalledWith(
      expect.objectContaining({ suppressed: 1 })
    );
  });

  it('uses an unref-ed real timer by default', async () => {
    const onSummary = vi.fn();
    const coalescer = new RefusalCoalescer({ onSummary, windowMs: 5 });
    coalescer.admit('cursor', 'bad_proof');
    coalescer.admit('cursor', 'bad_proof');
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(onSummary).toHaveBeenCalledTimes(1);
  });
});

describe('LedgerAuditor', () => {
  it('writes the coalesced count on flush and survives a failing sink', async () => {
    const logEvent = vi
      .fn()
      .mockResolvedValueOnce({ success: true })
      .mockResolvedValueOnce({ success: false, error: 'locked' })
      .mockRejectedValueOnce(new Error('gone'));
    const auditor = new LedgerAuditor(
      () => ({ logEvent }),
      () => 0,
      () => () => undefined
    );
    auditor.helloRefused('cursor', 'bad_proof');
    auditor.helloRefused('cursor', 'bad_proof');
    auditor.flush();
    auditor.helloAccepted({
      host_id: 'cursor',
      session_id: 's',
      profile: 'full',
    });
    await Promise.resolve();

    expect(logEvent).toHaveBeenCalledTimes(3);
    expect(logEvent.mock.calls[0][0]).toBe('data_access');
    const summary = JSON.parse(logEvent.mock.calls[1][2].metadata_json);
    expect(summary).toMatchObject({
      action: 'agent_hello_refused',
      host_id: 'cursor',
      host_authenticated: false,
      reason: 'bad_proof',
      coalesced: 1,
    });
    expect(summary).not.toHaveProperty('session_id');
  });

  it('skips quietly when no audit service exists yet', () => {
    const auditor = new LedgerAuditor(() => null);
    expect(() => auditor.helloRefused(null, 'not_hello')).not.toThrow();
  });
});

describe('endpoint paths', () => {
  it('exposes the ledger directory and descriptor under userData', () => {
    const previous = process.env.ELECTRON_USER_DATA;
    process.env.ELECTRON_USER_DATA = '/ud';
    try {
      expect(paths.agentLedgerDirPath).toBe(join('/ud', 'agent-ledger'));
      expect(paths.agentLedgerDescriptorPath).toBe(
        join('/ud', 'agent-ledger', 'descriptor.json')
      );
    } finally {
      if (previous === undefined) delete process.env.ELECTRON_USER_DATA;
      else process.env.ELECTRON_USER_DATA = previous;
    }
  });

  it('uses the sun_path limits of macOS and Linux', () => {
    expect(sunPathLimit('darwin')).toBe(104);
    expect(sunPathLimit('linux')).toBe(108);
    expect(fitsSunPath(`/${'a'.repeat(106)}`, 'linux')).toBe(true);
    expect(fitsSunPath(`/${'a'.repeat(106)}`, 'darwin')).toBe(false);
  });

  it('keeps the socket under userData when it fits', () => {
    const resolved = resolveLedgerEndpoint({
      userDataPath: '/Users/me/Library/Application Support/PersonalFLOW',
      platform: 'darwin',
    });
    expect(resolved.usesTmpdirFallback).toBe(false);
    expect(resolved.socketDirectory).toBe(resolved.ledgerDirectory);
  });

  it('refuses when even the tmpdir fallback is too long', () => {
    expect(() =>
      resolveLedgerEndpoint({
        userDataPath: `/${'u'.repeat(200)}`,
        tmpdir: `/${'t'.repeat(200)}`,
      })
    ).toThrow(/too long/);
  });
});

describe('no network listener', () => {
  const sourceRoot = join(__dirname, '../../../../../src/electron/main');

  function sources(dir: string): string[] {
    return readdirSync(join(sourceRoot, dir))
      .filter((name) => name.endsWith('.ts'))
      .map((name) => readFileSync(join(sourceRoot, dir, name), 'utf8'));
  }

  it('the ledger and socket modules never listen on a port or a host', () => {
    for (const source of [...sources('agentLedger'), ...sources('ipcSocket')]) {
      expect(source).not.toMatch(/listen\(\s*\d/);
      expect(source).not.toMatch(/listen\(\s*\{[^}]*\bport\b/);
      expect(source).not.toMatch(
        /\b(?:createConnection|connect)\(\s*\{[^}]*\bport\b/
      );
      expect(source).not.toMatch(
        /['"](?:127\.0\.0\.1|localhost|0\.0\.0\.0|::1?)['"]/
      );
    }
  });
});
