// SPDX-License-Identifier: EUPL-1.2
/**
 * The proxy's descriptor and disabled-marker reader (Story 70.5): every
 * refusal reason, and the marker's pid checks (D2).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.unmock('fs');
vi.unmock('node:fs');

import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  MAX_LEDGER_FILE_BYTES,
  disabledMarkerPathFor,
  isLedgerDisabled,
  readLedgerDescriptor,
} from '../../../../src/mcp/proxy/descriptorReader';
import { agentLedgerPathsFor } from '../../../../src/config/applicationPaths';
import { writeDisabledMarker } from '../../../../src/electron/main/agentLedger/disabledMarker';

const KEY = 'ab'.repeat(32);

describe('descriptorReader', () => {
  let dir: string;
  let descriptorPath: string;

  function write(path: string, body: unknown, mode = 0o600): void {
    writeFileSync(path, typeof body === 'string' ? body : JSON.stringify(body));
    chmodSync(path, mode);
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'pf-desc-'));
    descriptorPath = join(dir, 'descriptor.json');
  });

  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  describe('readLedgerDescriptor', () => {
    it('accepts a valid 0600 descriptor and decodes the key', () => {
      write(descriptorPath, { version: 1, endpoint: '/tmp/s.sock', key: KEY });
      const outcome = readLedgerDescriptor(descriptorPath);
      expect(outcome.ok).toBe(true);
      if (outcome.ok) {
        expect(outcome.descriptor.endpoint).toBe('/tmp/s.sock');
        expect(outcome.descriptor.key.toString('hex')).toBe(KEY);
      }
    });

    it.each([
      ['no argument', null, 'no_descriptor_argument'],
      ['a missing file', 'absent', 'unreadable'],
    ] as const)('refuses %s', (_label, which, reason) => {
      const path = which === null ? null : join(dir, which);
      expect(readLedgerDescriptor(path)).toEqual({ ok: false, reason });
    });

    it('refuses a directory', () => {
      const sub = join(dir, 'sub');
      mkdirSync(sub, { mode: 0o600 });
      expect(readLedgerDescriptor(sub)).toEqual({
        ok: false,
        reason: 'not_regular_file',
      });
    });

    it('refuses a non-object JSON body', () => {
      write(descriptorPath, '[1]');
      expect(readLedgerDescriptor(descriptorPath)).toEqual({
        ok: false,
        reason: 'invalid_json',
      });
    });

    it('refuses an empty endpoint', () => {
      write(descriptorPath, { version: 1, endpoint: '', key: KEY });
      expect(readLedgerDescriptor(descriptorPath)).toEqual({
        ok: false,
        reason: 'invalid_shape',
      });
    });

    it('refuses a file over the size cap', () => {
      write(descriptorPath, ' '.repeat(MAX_LEDGER_FILE_BYTES + 1));
      expect(readLedgerDescriptor(descriptorPath)).toEqual({
        ok: false,
        reason: 'too_large',
      });
    });

    it('reads nothing on Windows', () => {
      write(descriptorPath, { version: 1, endpoint: '/x', key: KEY });
      expect(
        readLedgerDescriptor(descriptorPath, { platform: 'win32' })
      ).toEqual({
        ok: false,
        reason: 'unsupported_platform',
      });
    });
  });

  describe('isLedgerDisabled', () => {
    const markerPath = () => disabledMarkerPathFor(descriptorPath);

    it('lives beside the descriptor', () => {
      expect(markerPath()).toBe(join(dir, 'agent-ledger-disabled.json'));
    });

    it('true for a valid marker naming a live pid', () => {
      write(markerPath(), { version: 1, pid: process.pid });
      expect(isLedgerDisabled(descriptorPath)).toBe(true);
    });

    it.each([
      ['a non-integer pid', { version: 1, pid: 1.5 }],
      ['a zero pid', { version: 1, pid: 0 }],
      ['a string pid', { version: 1, pid: '12' }],
      ['garbage', 'nope'],
    ])('false for %s', (_label, body) => {
      write(markerPath(), body);
      expect(isLedgerDisabled(descriptorPath)).toBe(false);
    });

    it('false for a marker with mode 0644', () => {
      write(markerPath(), { version: 1, pid: process.pid }, 0o644);
      expect(isLedgerDisabled(descriptorPath)).toBe(false);
    });

    it('false with no descriptor argument, no marker, or on Windows', () => {
      expect(isLedgerDisabled(null)).toBe(false);
      expect(isLedgerDisabled(descriptorPath)).toBe(false);
      write(markerPath(), { version: 1, pid: process.pid });
      expect(isLedgerDisabled(descriptorPath, { platform: 'win32' })).toBe(
        false
      );
    });
  });

  it('round trip: the marker the app writes is the marker the proxy reads (D2)', () => {
    const userData = join(dir, 'ud');
    const { descriptorPath: appDescriptor, disabledMarkerPath } =
      agentLedgerPathsFor(userData);
    writeDisabledMarker(disabledMarkerPath);
    expect(disabledMarkerPathFor(appDescriptor)).toBe(disabledMarkerPath);
    expect(isLedgerDisabled(appDescriptor)).toBe(true);
  });
});
