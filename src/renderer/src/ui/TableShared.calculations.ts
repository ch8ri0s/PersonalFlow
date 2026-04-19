// SPDX-License-Identifier: EUPL-1.2
import type { CalculationOption } from './TableShared.types';

// Column-footer calculation options for TableShared.
// Extracted from TableShared.tsx so the component file stays under
// the file-size budget enforced by scripts/check-component-sizes.cjs.

export const calculationOptions: CalculationOption[] = [
  {
    id: 'none',
    label: 'None',
    calculate: () => '',
  },
  {
    id: 'countEmpty',
    label: 'Count empty',
    calculate: (data: any[], field: string) => {
      const emptyCount = data.filter(
        (item) => !item[field] || item[field].toString().trim() === ''
      ).length;
      return `${emptyCount} empty`;
    },
  },
  {
    id: 'countFilled',
    label: 'Count filled',
    calculate: (data: any[], field: string) => {
      const filledCount = data.filter(
        (item) => item[field] && item[field].toString().trim() !== ''
      ).length;
      return `${filledCount} filled`;
    },
  },
  {
    id: 'percentEmpty',
    label: 'Percent empty',
    calculate: (data: any[], field: string) => {
      const emptyCount = data.filter(
        (item) => !item[field] || item[field].toString().trim() === ''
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
      const filledCount = data.filter(
        (item) => item[field] && item[field].toString().trim() !== ''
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
  data: any[]
): string => {
  const option = calculationOptions.find((opt) => opt.id === calculationType);
  if (!option || calculationType === 'none') return '';
  return option.calculate(data, columnId);
};
