// SPDX-License-Identifier: EUPL-1.2
/**
 * Loading slice — the global loading overlay flag and its optional message.
 */

import type { LoadingSlice, UISliceCreator } from './types';

export const createLoadingSlice: UISliceCreator<LoadingSlice> = (set) => ({
  globalLoading: false,
  loadingMessage: null,

  setGlobalLoading: (loading, message = null) =>
    set(
      { globalLoading: loading, loadingMessage: message },
      false,
      'setGlobalLoading'
    ),
});
