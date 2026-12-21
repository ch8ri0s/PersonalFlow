// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, vi } from 'vitest';
import {
  emitContactInteractionInserted,
  onContactInteractionInserted,
} from '../../../src/repositories/contactInteractionEvents';

describe('contactInteractionEvents', () => {
  it('delivers the contact id to every subscriber', () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = onContactInteractionInserted(a);
    const offB = onContactInteractionInserted(b);
    emitContactInteractionInserted('c1');
    expect(a).toHaveBeenCalledWith('c1');
    expect(b).toHaveBeenCalledWith('c1');
    offA();
    offB();
  });

  it('stops delivering after unsubscribe', () => {
    const a = vi.fn();
    const off = onContactInteractionInserted(a);
    off();
    emitContactInteractionInserted('c1');
    expect(a).not.toHaveBeenCalled();
  });

  it('isolates a throwing subscriber from the others', () => {
    const bad = onContactInteractionInserted(() => {
      throw new Error('x');
    });
    const good = vi.fn();
    const off = onContactInteractionInserted(good);
    expect(() => emitContactInteractionInserted('c9')).not.toThrow();
    expect(good).toHaveBeenCalledWith('c9');
    bad();
    off();
  });
});
