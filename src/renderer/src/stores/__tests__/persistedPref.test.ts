// SPDX-License-Identifier: EUPL-1.2
/**
 * persistedPref — the one validated, prefixed, error-safe UI preference path
 * (AD-106, Story 86.1).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

import {
  PREF_KEY_PREFIX,
  readPref,
  removePref,
  writePref,
} from '../ui/persistedPref';

const modeSchema = z.enum(['rail', 'pinned']);
const flagSchema = z.enum(['true', 'false']).transform((raw) => raw === 'true');

const MODE_KEY = 'personalflow:sidebarMode';

// ── Storage substitution helpers ────────────────────────────────────────────
const realStorage = window.localStorage;

const installStorage = (descriptor: PropertyDescriptor) =>
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    ...descriptor,
  });

const deny = (): never => {
  throw new DOMException('denied', 'SecurityError');
};

/** Every Storage method throws (quota, private mode, disabled storage). */
const installThrowingStorage = () =>
  installStorage({
    value: { getItem: deny, setItem: deny, removeItem: deny, clear: deny },
    writable: true,
  });

/** Merely touching `localStorage` throws (sandboxed / opaque origin). */
const installThrowingAccess = () => installStorage({ get: deny });

describe('persistedPref', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    installStorage({ value: realStorage, writable: true });
    localStorage.clear();
  });

  it('prefixes every key with personalflow:', () => {
    expect(PREF_KEY_PREFIX).toBe('personalflow:');
  });

  describe('readPref', () => {
    it('reads the prefixed key and returns the validated value', () => {
      localStorage.setItem(MODE_KEY, 'rail');

      expect(readPref('sidebarMode', modeSchema, 'pinned')).toBe('rail');
    });

    it('ignores an unprefixed key of the same name', () => {
      localStorage.setItem('sidebarMode', 'rail');

      expect(readPref('sidebarMode', modeSchema, 'pinned')).toBe('pinned');
    });

    it('returns the fallback when the value is missing', () => {
      expect(readPref('sidebarMode', modeSchema, 'pinned')).toBe('pinned');
    });

    it('returns the fallback when the value fails the schema', () => {
      localStorage.setItem(MODE_KEY, 'bogus');

      expect(readPref('sidebarMode', modeSchema, 'pinned')).toBe('pinned');
    });

    it('validates the raw string — a JSON-encoded value is invalid', () => {
      localStorage.setItem(MODE_KEY, '"rail"');

      expect(readPref('sidebarMode', modeSchema, 'pinned')).toBe('pinned');
    });

    it('applies the schema output (raw `false` read as a boolean)', () => {
      localStorage.setItem('personalflow:expandOnHover', 'false');

      expect(readPref('expandOnHover', flagSchema, true)).toBe(false);
    });

    it('calls a function fallback when the value is missing or invalid', () => {
      const fallback = vi.fn((): 'rail' | 'pinned' => 'rail');

      expect(readPref('sidebarMode', modeSchema, fallback)).toBe('rail');
      localStorage.setItem(MODE_KEY, 'bogus');
      expect(readPref('sidebarMode', modeSchema, fallback)).toBe('rail');

      expect(fallback).toHaveBeenCalledTimes(2);
    });

    it('does not call a function fallback when a valid value is stored', () => {
      const fallback = vi.fn((): 'rail' | 'pinned' => 'rail');
      localStorage.setItem(MODE_KEY, 'pinned');

      expect(readPref('sidebarMode', modeSchema, fallback)).toBe('pinned');
      expect(fallback).not.toHaveBeenCalled();
    });

    it('returns the fallback when getItem throws', () => {
      // A valid value in the real storage proves the throw is what's handled.
      localStorage.setItem(MODE_KEY, 'rail');
      installThrowingStorage();

      expect(readPref('sidebarMode', modeSchema, 'pinned')).toBe('pinned');
    });

    it('returns the fallback when accessing localStorage throws', () => {
      localStorage.setItem(MODE_KEY, 'rail');
      installThrowingAccess();

      expect(readPref('sidebarMode', modeSchema, () => 'pinned')).toBe(
        'pinned'
      );
    });
  });

  describe('writePref', () => {
    it('stores an enum literal as the raw string, never JSON', () => {
      expect(writePref('sidebarMode', 'rail')).toBe(true);

      expect(localStorage.getItem(MODE_KEY)).toBe('rail');
    });

    it('stores booleans as raw true / false', () => {
      writePref('expandOnHover', false);
      expect(localStorage.getItem('personalflow:expandOnHover')).toBe('false');

      writePref('expandOnHover', true);
      expect(localStorage.getItem('personalflow:expandOnHover')).toBe('true');
    });

    it('round-trips through readPref', () => {
      writePref('expandOnHover', false);

      expect(readPref('expandOnHover', flagSchema, true)).toBe(false);
    });

    it('swallows a setItem error and reports the failure', () => {
      installThrowingStorage();

      expect(() => writePref('sidebarMode', 'rail')).not.toThrow();
      expect(writePref('sidebarMode', 'rail')).toBe(false);
    });

    it('swallows a localStorage access error and reports the failure', () => {
      installThrowingAccess();

      expect(writePref('sidebarMode', 'rail')).toBe(false);
    });
  });

  describe('removePref', () => {
    it('removes only the prefixed key', () => {
      localStorage.setItem(MODE_KEY, 'rail');
      localStorage.setItem('sidebarMode', 'rail');

      removePref('sidebarMode');

      expect(localStorage.getItem(MODE_KEY)).toBeNull();
      expect(localStorage.getItem('sidebarMode')).toBe('rail');
    });

    it('swallows a removeItem error', () => {
      installThrowingStorage();

      expect(() => removePref('sidebarMode')).not.toThrow();
    });

    it('swallows a localStorage access error', () => {
      installThrowingAccess();

      expect(() => removePref('sidebarMode')).not.toThrow();
    });
  });
});
