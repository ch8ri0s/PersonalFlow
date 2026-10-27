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
 * The shell's store at rest — Classic mode, the rail pinned in a wide window
 * (no pointer, focus, hold or latch), every panel,
 * modal and graph overlay closed — over a clear `localStorage`.
 * `overrides` is merged on top.
 */
export function resetShellState(overrides: Partial<UIStore> = {}): void {
  localStorage.clear();
  useUIStore.setState({
    viewMode: 'classic',
    graphMode: initialGraphMode,
    sidebarMode: 'pinned',
    // Story 87.6: the nav rail's facts and commits at rest, a wide window.
    expandOnHover: true,
    // Story 87.11: the first-run hint already seen, so it never shows here.
    railHintSeen: true,
    pointerInside: false,
    focusInside: false,
    holdCount: 0,
    hoverExpanded: false,
    focusLatch: false,
    transitioning: false,
    viewportNarrow: false,
    viewportCompact: false,
    enhancementSidebarOpen: false,
    layerCount: 0,
    aiAssistantOpen: false,
    drawerOpen: false,
    commandPaletteOpen: false,
    modalCount: 0,
    showGlobalAddModal: false,
    showGlobalAddCompanyModal: false,
    ...overrides,
  });
}
