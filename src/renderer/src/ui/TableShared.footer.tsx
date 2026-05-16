// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Check, Plus } from 'lucide-react';
import { Button } from './shadcn/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from './shadcn/dropdown-menu';
import type { TableFooterProps } from './TableShared.types';
import {
  calculationOptions,
  getCalculationValue,
} from './TableShared.calculations';

// Extracted from TableShared.tsx to keep the parent file under the
// ESLint max-lines budget (400). Behaviour is unchanged.
export const TableFooter: React.FC<TableFooterProps> = ({
  columns,
  data,
  columnCalculations,
  onCalculationChange,
  totalCount,
  showCheckbox = false,
}) => {
  return (
    <tfoot className="bg-muted/50 dark:bg-muted border-t border-border">
      <tr>
        {showCheckbox && <td className="py-3 px-4"></td>}
        <td className="py-3 px-4">
          <span className="text-xs font-medium text-[var(--color-gray-700)] dark:text-[var(--color-gray-300)]">
            {totalCount} total
          </span>
        </td>
        {columns.slice(showCheckbox ? 1 : 0).map((column, index) => {
          // Skip the first column if we already showed the total count there
          if (index === 0 && !showCheckbox) return null;

          return (
            <td key={column.id} className="py-3 px-4">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-xs text-brand-600 dark:text-brand-400 hover:bg-brand-50 dark:hover:bg-brand-900/20 p-1 w-full justify-start"
                  >
                    {getCalculationValue(
                      column.id,
                      columnCalculations[column.id] || 'none',
                      data
                    ) ? (
                      <span>
                        {getCalculationValue(
                          column.id,
                          columnCalculations[column.id] || 'none',
                          data
                        )}
                      </span>
                    ) : (
                      <>
                        <Plus className="h-3 w-3 mr-1" aria-hidden="true" />
                        <span>Add calculation</span>
                      </>
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-40">
                  {calculationOptions.map((option) => (
                    <DropdownMenuItem
                      key={option.id}
                      onClick={() => onCalculationChange(column.id, option.id)}
                      className="text-xs"
                    >
                      {columnCalculations[column.id] === option.id && (
                        <Check className="h-3 w-3 mr-1" aria-hidden="true" />
                      )}
                      {option.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </td>
          );
        })}
      </tr>
    </tfoot>
  );
};
