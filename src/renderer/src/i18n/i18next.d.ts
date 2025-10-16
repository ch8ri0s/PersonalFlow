/**
 * TypeScript type definitions for i18next
 *
 * This file provides type safety for translation keys throughout the application.
 * It ensures that all translation keys used in components are validated at compile time.
 *
 * Benefits:
 * - Autocomplete for translation keys in IDEs
 * - Compile-time error detection for typos
 * - Refactoring safety when renaming translation keys
 *
 * @see https://react.i18next.com/latest/typescript
 */

import 'react-i18next';
import type en from './locales/en.json';

declare module 'react-i18next' {
  interface CustomTypeOptions {
    // Set the default namespace
    defaultNS: 'translation';

    // Define the structure of translation resources
    resources: {
      translation: typeof en;
    };
  }
}
