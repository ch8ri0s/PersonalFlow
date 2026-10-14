// SPDX-License-Identifier: EUPL-1.2
/**
 * Shared uiStore helpers for the shell tests (Story 86.7).
 *
 * Unlike `shellStubs`, this module registers no `vi.mock`s, so any test may
 * import it — including the ones under `src/renderer/src/**\/__tests__`.
 */
import { onTestFinished, vi } from 'vitest';

import { useUIStore } from '../../../../../src/renderer/src/stores/uiStore';
import type { UIStore } from '../../../../../src/renderer/src/stores/uiStore';
import { initialGraphMode } from '../../../../../src/renderer/src/stores/ui/graphSlice';

type NavigateClassic = UIStore['navigateClassic'];

/**
 * Swaps the store's `navigateClassic` for a spy and puts the real action back
 * when the current test finishes. Call it in a test or a `beforeEach`.
 *
 * `callThrough`: the spy also runs the real action (the mode switch and the
 * navigation through the registered router).
 */
export function spyOnNavigateClassic({ callThrough = false } = {}) {
  const real = useUIStore.getState().navigateClassic;
  const spy = callThrough
    ? vi.fn<NavigateClassic>(real)
    : vi.fn<NavigateClassic>();
  useUIStore.setState({ navigateClassic: spy });
  onTestFinished(() => {
    useUIStore.setState({ navigateClassic: real });
  });
  return spy;
}

/**
 * The shell's store at rest — Classic mode, the rail pinned, every panel,
 * modal and graph overlay closed — over a clear `localStorage`.
 * `overrides` is merged on top.
 */
export function resetShellState(overrides: Partial<UIStore> = {}): void {
  localStorage.clear();
  useUIStore.setState({
    viewMode: 'classic',
    graphMode: initialGraphMode,
    sidebarMode: 'pinned',
    aiAssistantOpen: false,
    drawerOpen: false,
    commandPaletteOpen: false,
    modalCount: 0,
    showGlobalAddModal: false,
    showGlobalAddCompanyModal: false,
    ...overrides,
  });
}
