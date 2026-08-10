// SPDX-License-Identifier: EUPL-1.2
/**
 * Unit tests for decideModeSwitchFocus (Story 61.4) — every decision row,
 * including the fail-closed behaviour on an unknown entity type.
 */

import { describe, it, expect } from 'vitest';
import {
  MODE_PORTABLE_ENTITY_TYPES,
  decideModeSwitchFocus,
} from '../../../src/renderer/src/hooks/domain/modeFocusHandoff';

const NODE = 'entity-1';

describe('MODE_PORTABLE_ENTITY_TYPES', () => {
  it('is exactly Contact — the only type both modes seed', () => {
    expect([...MODE_PORTABLE_ENTITY_TYPES]).toEqual(['Contact']);
  });
});

describe('decideModeSwitchFocus', () => {
  it('re-focuses a focused Contact', () => {
    expect(
      decideModeSwitchFocus({
        focusedNodeId: NODE,
        focusedEntityType: 'Contact',
      })
    ).toEqual({ action: 'refocus', nodeId: NODE });
  });

  it('resets for a focused Company', () => {
    expect(
      decideModeSwitchFocus({
        focusedNodeId: NODE,
        focusedEntityType: 'Company',
      })
    ).toEqual({ action: 'reset' });
  });

  it('resets for a focused Tag', () => {
    expect(
      decideModeSwitchFocus({ focusedNodeId: NODE, focusedEntityType: 'Tag' })
    ).toEqual({ action: 'reset' });
  });

  it('does nothing when nothing is focused', () => {
    expect(
      decideModeSwitchFocus({
        focusedNodeId: null,
        focusedEntityType: 'Contact',
      })
    ).toEqual({ action: 'none' });
    expect(decideModeSwitchFocus({ focusedNodeId: undefined })).toEqual({
      action: 'none',
    });
    expect(decideModeSwitchFocus({ focusedNodeId: '' })).toEqual({
      action: 'none',
    });
  });

  it.each([
    ['absent', undefined],
    ['null', null],
    ['empty', ''],
    ['whitespace', '   '],
    ['unknown type', 'Meeting'],
    ['another unknown type', 'Email'],
  ])('fails CLOSED to reset for an %s entity type', (_label, entityType) => {
    // Story 61.2 shipped a mode allowlist that failed OPEN and it was a review
    // finding — an unrecognised type must never yield `refocus`.
    expect(
      decideModeSwitchFocus({
        focusedNodeId: NODE,
        focusedEntityType: entityType,
      })
    ).toEqual({ action: 'reset' });
  });

  it('tolerates casing and padding on a portable type', () => {
    expect(
      decideModeSwitchFocus({
        focusedNodeId: NODE,
        focusedEntityType: ' contact ',
      })
    ).toEqual({ action: 'refocus', nodeId: NODE });
  });

  it('never throws on a malformed input', () => {
    expect(() =>
      decideModeSwitchFocus({ focusedNodeId: null, focusedEntityType: null })
    ).not.toThrow();
  });
});
