// SPDX-License-Identifier: EUPL-1.2
import React from 'react';

/**
 * The privacy line (steps 1 and 3 only). Its sentence must stay true in the
 * current state and never make an absolute claim (OQ1: copy is sample).
 */
export const PrivacyLine: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => (
  <p
    data-testid="onboarding-privacy"
    className="text-setup-privacy text-setup-nav-fg-muted"
  >
    {children}
  </p>
);
