// SPDX-License-Identifier: EUPL-1.2
/**
 * Onboarding routes and step config (Story 93.1). Three steps, plus two guide
 * mount points that add no step: a guide shows the step it returns to.
 */

export const ONBOARDING_STEP_TOTAL = 3;

export type OnboardingStepNumber = 1 | 2 | 3;

/** Step routes: step 1 "Welcome", step 2 "Ask your contacts", step 3 "Setup complete". */
export const ONBOARDING_STEP_ROUTES = {
  1: '/welcome',
  2: '/onboarding/ai',
  3: '/onboarding/complete',
} as const satisfies Record<OnboardingStepNumber, string>;

/** Guide mount points (contents: Story 91.9 local AI, Story 92.4 assistant). */
export const ONBOARDING_GUIDE_ROUTES = {
  localAi: '/onboarding/local-ai',
  assistant: '/onboarding/assistant',
} as const;

export type OnboardingGuide = keyof typeof ONBOARDING_GUIDE_ROUTES;

/** Router state a guide is opened with: the step it returns to. */
export interface OnboardingGuideLocationState {
  openerStep: 2 | 3;
}

/** Clamp any value to a step number; anything unknown is step 1. */
export function toStepNumber(step: unknown): OnboardingStepNumber {
  return step === 2 || step === 3 ? step : 1;
}

/** The route of a step (the resume target of a stored step). */
export function routeForStep(step: unknown): string {
  const number = toStepNumber(step);
  if (number === 2) return ONBOARDING_STEP_ROUTES[2];
  if (number === 3) return ONBOARDING_STEP_ROUTES[3];
  return ONBOARDING_STEP_ROUTES[1];
}

/** The step a guide returns to, from router state; step 2 by default. */
export function guideOpenerStep(state: unknown): 2 | 3 {
  const opener = (state as Partial<OnboardingGuideLocationState> | null)
    ?.openerStep;
  return opener === 3 ? 3 : 2;
}
