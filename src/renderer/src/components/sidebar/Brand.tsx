// SPDX-License-Identifier: EUPL-1.2
/**
 * The sidebar brand (Stories 87.3, 87.10): the rail's brand mark and the
 * expanded panel's lockup, which the sidebar frame shows in both modes.
 */
import React from 'react';
import symbolSvg from '../../assets/symbol.svg';

/** The white brand symbol on the gradient (decorative). */
const BrandSymbol: React.FC<{ className: string }> = ({ className }) => (
  <img
    src={symbolSvg}
    alt=""
    aria-hidden="true"
    className={className}
    style={{ filter: 'brightness(0) invert(1)' }}
  />
);

/**
 * Brand mark (rail): the 34px palette-accent gradient square with the white
 * symbol. Non-interactive `role="img"` named "PersonalFLOW"; no tooltip.
 */
export const BrandMark: React.FC = () => (
  <div
    className="w-[34px] h-[34px] rounded-[9px] bg-gradient-to-br from-shell-brand-mark-from to-shell-brand-mark-to flex items-center justify-center flex-shrink-0 shadow-shell-brand-glow"
    role="img"
    aria-label="PersonalFLOW"
    data-testid="sidebar-brand-mark"
  >
    <BrandSymbol className="w-[22px] h-[22px]" />
  </div>
);

/**
 * Brand lockup (labels visible): a 22px mark + the "Personal" / "FLOW"
 * wordmark. The whole lockup is one non-interactive `role="img"` named
 * "PersonalFLOW"; the wordmark spans are decorative (`aria-hidden`), so the
 * logotype's intentionally low-contrast orange is exempt (DESIGN › Colors).
 */
export const BrandLockup: React.FC = () => (
  <div
    className="flex items-center gap-2"
    role="img"
    aria-label="PersonalFLOW"
    data-testid="sidebar-brand-lockup"
  >
    <div
      className="w-[22px] h-[22px] rounded-shell-sm bg-gradient-to-br from-shell-brand-mark-from to-shell-brand-mark-to flex items-center justify-center flex-shrink-0 shadow-shell-brand-glow-sm"
      aria-hidden="true"
    >
      <BrandSymbol className="w-[14px] h-[14px]" />
    </div>
    <div className="flex flex-col leading-none" aria-hidden="true">
      <span
        aria-hidden="true"
        className="text-shell-brand-wordmark-prefix text-shell-nav-fg/50"
      >
        Personal
      </span>
      <span
        aria-hidden="true"
        className="text-shell-brand-wordmark text-shell-accent-orange"
      >
        FLOW
      </span>
    </div>
  </div>
);
