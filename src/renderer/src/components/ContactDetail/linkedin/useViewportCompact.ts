// SPDX-License-Identifier: EUPL-1.2
/**
 * useViewportCompact — true while the window is narrower than
 * `NAV_DEFAULT_PINNED_MIN_WIDTH` (1400px), the width below which the LinkedIn
 * column is 350px wide and mutually exclusive with the AI chat panel
 * (Story 87.5, UX-DR240).
 *
 * Story 87.6: it reads `navRailSlice`'s `viewportCompact`, which the shell's
 * one `resize` listener (`useNavRailController`) keeps current, so the
 * column and the sidebar follow the same flag.
 */
import { useUIStore, selectViewportCompact } from '../../../stores/uiStore';

export function useViewportCompact(): boolean {
  return useUIStore(selectViewportCompact);
}
