// SPDX-License-Identifier: EUPL-1.2
/**
 * Calculation functions for table footer statistics
 * Extracted to reduce file complexity
 */

export interface CalculationOption {
  id: string;
  label: string;
  calculate: (data: any[], field: string) => string;
}

const checkIfEmpty = (value: any): boolean => {
  return (
    !value ||
    value === '' ||
    (Array.isArray(value) && value.length === 0) ||
    (typeof value === 'string' && value.trim() === '')
  );
};

const checkIfFilled = (value: any): boolean => {
  return (
    value &&
    value !== '' &&
    !(Array.isArray(value) && value.length === 0) &&
    !(typeof value === 'string' && value.trim() === '')
  );
};

export const calculationOptions: CalculationOption[] = [
  { id: 'none', label: 'None', calculate: () => '' },
  {
    id: 'countEmpty',
    label: 'Count empty',
    calculate: (data: any[], field: string) => {
      const emptyCount = data.filter((item) =>
        checkIfEmpty(item[field])
      ).length;
      return `${emptyCount} empty`;
    },
  },
  {
    id: 'countFilled',
    label: 'Count filled',
    calculate: (data: any[], field: string) => {
      const filledCount = data.filter((item) =>
        checkIfFilled(item[field])
      ).length;
      return `${filledCount} filled`;
    },
  },
  {
    id: 'percentEmpty',
    label: 'Percent empty',
    calculate: (data: any[], field: string) => {
      const emptyCount = data.filter((item) =>
        checkIfEmpty(item[field])
      ).length;
      const percentage =
        data.length > 0 ? Math.round((emptyCount / data.length) * 100) : 0;
      return `${percentage}% empty`;
    },
  },
  {
    id: 'percentFilled',
    label: 'Percent filled',
    calculate: (data: any[], field: string) => {
      const filledCount = data.filter((item) =>
        checkIfFilled(item[field])
      ).length;
      const percentage =
        data.length > 0 ? Math.round((filledCount / data.length) * 100) : 0;
      return `${percentage}% filled`;
    },
  },
];

export const getCalculationValue = (
  columnId: string,
  calculationType: string,
  calculationOptions: CalculationOption[],
  getFilteredData: () => any[],
  getColumnValue: (row: any) => any
): string => {
  const option = calculationOptions.find((opt) => opt.id === calculationType);
  if (!option || calculationType === 'none') return '';

  const filteredData = getFilteredData();
  const values = filteredData.map((row) => getColumnValue(row));
  const tempData = values.map((value) => ({ [columnId]: value }));

  return option.calculate(tempData, columnId);
};
