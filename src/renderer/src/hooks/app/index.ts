// SPDX-License-Identifier: EUPL-1.2
// App-Level Hooks - Application-wide functionality

// Core App State
export { useTheme } from './useTheme';
export { useSettings } from './useSettings';
export { useSidebar } from './useSidebar';
export { useUserProfile } from './useUserProfile';
export type { UserProfile } from './useUserProfile';
export { useOnboarding } from './useOnboarding';
export type { OnboardingState } from './useOnboarding';
export { useContextualTips } from './useContextualTips';

// App Lifecycle & Performance
export { useServiceReadiness } from './useServiceReadiness';
export { useStartupOptimization } from './useStartupOptimization';

// Integrations & Connectors
export { useConnectors } from './useConnectors';
export { useIntegrationStatus } from './useIntegrationStatus';

// Analytics & Tracking
export { useAnalytics } from './useAnalytics';

// UI Preferences
export { useDisplayDensity } from './useDisplayDensity';
export type { DisplayDensity } from './useDisplayDensity';

// UI Feedback
export { useToast, truncate } from './useToast';
export type { ToastConfig, PromiseToastMessages } from './useToast';

// Internationalization
export { useTranslation } from './useTranslation';
