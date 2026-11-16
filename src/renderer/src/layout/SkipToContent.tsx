// SPDX-License-Identifier: EUPL-1.2
/**
 * SkipToContent — the shell's "Skip to content" link, its first focusable
 * element (Story 87.9; DESIGN › skip-link).
 *
 * - Visually hidden (`sr-only`) until focused; then it shows over the top
 *   bar in the inverted tooltip colours, 8px from the top and 80px
 *   (`--shell-traffic-light-clearance`) from the left on macOS, 8px
 *   elsewhere. It overlays the bar and never shifts layout.
 * - `no-drag` on macOS so it stays clickable inside the drag region.
 * - Activation focuses `<main id="shell-main" tabindex="-1">` without
 *   scrolling. The app routes
 *   by hash, so the link's default navigation is prevented: following
 *   `#shell-main` would replace the route.
 */
import React, { useCallback } from 'react';
import { useTranslation } from '../hooks/app/useTranslation';
import { SHELL_MAIN_ID } from '../config/shellIds';
import { isMac } from '../utils/platform';
import { noDragStyle } from '../components/TopBar/topBarStyles';

/** Focus-visible is the global 2px outline with a 2px offset. */
export const SKIP_LINK_CLASS =
  'fixed top-shell-skip-link-offset z-50 not-focus:sr-only rounded-shell-sm bg-shell-tooltip-bg px-2 py-1 font-shell text-shell-tooltip text-shell-tooltip-fg';

export const SkipToContent: React.FC = () => {
  const { t } = useTranslation();

  const skipToContent = useCallback((event: React.MouseEvent) => {
    event.preventDefault();
    document.getElementById(SHELL_MAIN_ID)?.focus({ preventScroll: true });
  }, []);

  return (
    <a
      href={`#${SHELL_MAIN_ID}`}
      onClick={skipToContent}
      data-testid="skip-to-content"
      className={`${SKIP_LINK_CLASS} ${
        isMac()
          ? 'left-shell-traffic-light-clearance'
          : 'left-shell-skip-link-offset'
      }`}
      style={noDragStyle()}
    >
      {t('shell.skipToContent')}
    </a>
  );
};

export default SkipToContent;
