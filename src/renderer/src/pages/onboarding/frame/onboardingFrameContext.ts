// SPDX-License-Identifier: EUPL-1.2
import { createContext, useContext } from 'react';

/** What a step can ask of the onboarding frame (Story 93.1). */
export interface OnboardingFrameContextValue {
  /**
   * Announce one outcome through the frame's single polite live region
   * (e.g. "512 contacts added from Apple Contacts. Continue is available.").
   */
  announce: (message: string) => void;
}

/** No-op default, so a step rendered alone (stories, unit tests) still works. */
export const OnboardingFrameContext =
  createContext<OnboardingFrameContextValue>({ announce: () => undefined });

export function useOnboardingFrame(): OnboardingFrameContextValue {
  return useContext(OnboardingFrameContext);
}
