export const getTestIds = (dataTestId?: string) => ({
  container: dataTestId || 'company-autocomplete',
  dropdown: dataTestId
    ? `${dataTestId}-dropdown`
    : 'company-autocomplete-dropdown',
});
