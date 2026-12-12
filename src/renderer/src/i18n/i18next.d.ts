/**
 * TypeScript type definitions for i18next
 *
 * This file configures i18next to return strings and accept flexible key types.
 * We disable strict key validation to allow dynamic key construction like `namespace.${key}`.
 *
 * Benefits:
 * - t() always returns string (not unknown or null)
 * - Allows dynamic key patterns
 * - Compatible with our namespaced translation helpers
 *
 * @see https://react.i18next.com/latest/typescript
 */

import 'i18next';
import 'react-i18next';
import type { ReactNode } from 'react';

declare module 'i18next' {
  interface CustomTypeOptions {
    // Set the default namespace
    defaultNS: 'translation';

    // Ensure t() returns string instead of unknown/null
    returnNull: false;

    // Disable allowObjectInHTMLChildren to avoid ReactI18NextChildren compatibility issues
    // This ensures children types are compatible with standard ReactNode
    allowObjectInHTMLChildren: false;

    // i18next 27 turned this on by default. With it, `t` is no longer
    // assignable to the plain `(key, options?) => string` translator types
    // that helpers take (`Translate` and friends), so keep the v26 typing.
    strictInterpolationChecks: false;
  }
}

declare module 'react-i18next' {
  interface CustomTypeOptions {
    // Set the default namespace
    defaultNS: 'translation';

    // Ensure t() returns string instead of unknown/null
    returnNull: false;

    // Disable allowObjectInHTMLChildren to avoid ReactI18NextChildren compatibility issues
    allowObjectInHTMLChildren: false;
  }

  // Override ReactI18NextChildren to be compatible with ReactNode
  type ReactI18NextChildren = ReactNode;
}
