// tests/e2e/helpers/index.ts

export { ConsoleMonitor } from './console-monitor';
export { NetworkMonitor } from './network-monitor';
export { LogCapture } from './log-capture';
export {
  scanForRawTranslationKeys,
  assertNoRawTranslationKeys,
} from './i18n-scanner';
export {
  auditAccessibility,
  assertNoCriticalA11yViolations,
} from './a11y-checker';
export type { A11yViolation } from './a11y-checker';
export {
  takeScreenshot,
  saveDomSnapshot,
  StateChangeScreenshotter,
} from './screenshot';
export { submitMultiStepModal } from './modal';
export * from './seed-data';
export * from './types';
