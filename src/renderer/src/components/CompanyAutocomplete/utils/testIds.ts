// SPDX-License-Identifier: EUPL-1.2
export const getTestIds = (dataTestId?: string) => ({
  container: dataTestId || 'company-autocomplete',
  dropdown: dataTestId
    ? `${dataTestId}-dropdown`
    : 'company-autocomplete-dropdown',
});
