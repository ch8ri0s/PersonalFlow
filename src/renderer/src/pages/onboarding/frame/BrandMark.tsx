// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import symbolSvg from '../../../assets/symbol.svg';

/**
 * The onboarding brand row (UX-DR13): the 22px gradient mark (decorative)
 * and the product name. "PersonalFLOW" is the brand, never translated.
 */
export const BrandMark: React.FC = () => (
  <div className="flex items-center gap-[8px]" data-testid="onboarding-brand">
    <span
      aria-hidden="true"
      className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-setup-sm bg-gradient-to-br from-setup-brand-mark-from to-setup-brand-mark-to"
    >
      <img
        src={symbolSvg}
        alt=""
        className="h-[14px] w-[14px]"
        style={{ filter: 'brightness(0) invert(1)' }}
      />
    </span>
    <span className="text-setup-row-title text-setup-nav-fg">PersonalFLOW</span>
  </div>
);
