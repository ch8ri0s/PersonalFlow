// SPDX-License-Identifier: EUPL-1.2
/**
 * usePaneIconOnly — true while the contact-details pane (the content column
 * minus the LinkedIn column) is narrower than
 * `--shell-header-icon-only-threshold` (760px), measured with a
 * `ResizeObserver` on the pane (Story 87.5). The contact header then renders
 * every action icon-only, keeping its name and tooltip.
 */
import { useEffect, useState } from 'react';

export const HEADER_ICON_ONLY_THRESHOLD_VAR =
  '--shell-header-icon-only-threshold';
const DEFAULT_THRESHOLD_PX = 760;

/** The threshold from the token, or 760 when it is unset or unreadable. */
export const readIconOnlyThreshold = (): number => {
  const raw = globalThis
    .getComputedStyle(globalThis.document.documentElement)
    .getPropertyValue(HEADER_ICON_ONLY_THRESHOLD_VAR);
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_THRESHOLD_PX;
};

export function usePaneIconOnly(paneNode: HTMLElement | null): boolean {
  const [iconOnly, setIconOnly] = useState(false);

  useEffect(() => {
    if (!paneNode) return undefined;
    const threshold = readIconOnlyThreshold();
    const measure = (): void => {
      const { width } = paneNode.getBoundingClientRect();
      // An unmeasured (0) pane is not "narrow": labels stay until laid out.
      setIconOnly(width > 0 && width < threshold);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(paneNode);
    return () => observer.disconnect();
  }, [paneNode]);

  return iconOnly;
}
