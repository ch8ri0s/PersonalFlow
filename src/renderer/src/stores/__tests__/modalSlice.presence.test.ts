// SPDX-License-Identifier: EUPL-1.2
/**
 * modalSlice — the command palette's open state and the modal / layer
 * presence counters, plus `selectModalOpen` / `selectLayerOpen` (Story 86.2).
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { selectLayerOpen, selectModalOpen, useUIStore } from '../uiStore';
import * as selectors from '../ui/selectors';

const state = () => useUIStore.getState();

describe('modalSlice — palette and presence counters', () => {
  beforeEach(() => {
    useUIStore.setState({
      commandPaletteOpen: false,
      modalCount: 0,
      layerCount: 0,
    });
  });

  it('starts closed with both counters at 0', () => {
    // Fresh defaults come from the slice creator, not the reset above
    const { commandPaletteOpen, modalCount, layerCount } =
      useUIStore.getInitialState();

    expect(commandPaletteOpen).toBe(false);
    expect(modalCount).toBe(0);
    expect(layerCount).toBe(0);
  });

  it('re-exports the selectors from uiStore', () => {
    expect(selectModalOpen).toBe(selectors.selectModalOpen);
    expect(selectLayerOpen).toBe(selectors.selectLayerOpen);
  });

  // ---------------------------------------------------------------------------
  // Command palette
  // ---------------------------------------------------------------------------
  describe('command palette', () => {
    it('setCommandPaletteOpen writes the given value', () => {
      state().setCommandPaletteOpen(true);
      expect(state().commandPaletteOpen).toBe(true);

      state().setCommandPaletteOpen(false);
      expect(state().commandPaletteOpen).toBe(false);
    });

    it('toggleCommandPalette flips the state', () => {
      state().toggleCommandPalette();
      expect(state().commandPaletteOpen).toBe(true);

      state().toggleCommandPalette();
      expect(state().commandPaletteOpen).toBe(false);
    });
  });

  // ---------------------------------------------------------------------------
  // Counters
  // ---------------------------------------------------------------------------
  describe('modalCount', () => {
    it('counts nested modals 1 → 2 → 0', () => {
      state().incrementModalCount();
      expect(state().modalCount).toBe(1);

      state().incrementModalCount();
      expect(state().modalCount).toBe(2);

      state().decrementModalCount();
      state().decrementModalCount();
      expect(state().modalCount).toBe(0);
    });

    it('stays at 0 on an over-release', () => {
      state().decrementModalCount();
      expect(state().modalCount).toBe(0);

      state().incrementModalCount();
      state().decrementModalCount();
      state().decrementModalCount();
      expect(state().modalCount).toBe(0);
    });

    it('never touches layerCount', () => {
      state().incrementModalCount();
      expect(state().layerCount).toBe(0);
    });
  });

  describe('layerCount', () => {
    it('counts layers 1 → 2 → 0', () => {
      state().incrementLayerCount();
      state().incrementLayerCount();
      expect(state().layerCount).toBe(2);

      state().decrementLayerCount();
      expect(state().layerCount).toBe(1);

      state().decrementLayerCount();
      expect(state().layerCount).toBe(0);
    });

    it('stays at 0 on an over-release', () => {
      state().decrementLayerCount();
      expect(state().layerCount).toBe(0);
    });

    it('never touches modalCount', () => {
      state().incrementLayerCount();
      expect(state().modalCount).toBe(0);
    });
  });

  // ---------------------------------------------------------------------------
  // Selectors
  // ---------------------------------------------------------------------------
  describe('selectModalOpen', () => {
    it('is false with nothing open', () => {
      expect(selectModalOpen(state())).toBe(false);
    });

    it('is true while any modal is counted, until the count reaches 0', () => {
      state().incrementModalCount();
      state().incrementModalCount();
      expect(selectModalOpen(state())).toBe(true);

      state().decrementModalCount();
      expect(selectModalOpen(state())).toBe(true);

      state().decrementModalCount();
      expect(selectModalOpen(state())).toBe(false);
    });

    it('is true with only the palette open', () => {
      state().setCommandPaletteOpen(true);

      expect(state().modalCount).toBe(0);
      expect(selectModalOpen(state())).toBe(true);
    });

    it('ignores layerCount', () => {
      state().incrementLayerCount();
      state().incrementLayerCount();

      expect(selectModalOpen(state())).toBe(false);
    });
  });

  describe('selectLayerOpen', () => {
    it('is true while a layer is counted', () => {
      expect(selectLayerOpen(state())).toBe(false);

      state().incrementLayerCount();
      expect(selectLayerOpen(state())).toBe(true);

      state().decrementLayerCount();
      expect(selectLayerOpen(state())).toBe(false);
    });

    it('ignores modals and the palette', () => {
      state().incrementModalCount();
      state().setCommandPaletteOpen(true);

      expect(selectLayerOpen(state())).toBe(false);
    });
  });
});
