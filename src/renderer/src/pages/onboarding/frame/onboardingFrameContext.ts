// SPDX-License-Identifier: EUPL-1.2
import { createContext, useContext, type ReactNode } from 'react';

/** What a step can ask of the onboarding frame (Story 93.1). */
export interface OnboardingFrameContextValue {
  /**
   * Announce one outcome through the frame's single polite live region
   * (e.g. "512 contacts added from Apple Contacts. Continue is available.").
   */
  announce: (message: string) => void;
  /**
   * The graph pane's header, legend and caption when the pane is not drawn
   * (viewport under 800px): `OnboardingPane` renders it at the end of the
   * left column (Story 93.2). Undefined while the pane is drawn.
   */
  graphText?: ReactNode;
}

/** No-op default, so a step rendered alone (stories, unit tests) still works. */
export const OnboardingFrameContext =
  createContext<OnboardingFrameContextValue>({ announce: () => undefined });

export function useOnboardingFrame(): OnboardingFrameContextValue {
  return useContext(OnboardingFrameContext);
}
