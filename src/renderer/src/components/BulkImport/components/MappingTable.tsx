// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { MappingTableRow } from './MappingTableRow';
import { LoadingSpinner } from '../../LoadingSpinner';

interface ColumnMapping {
  csv_column_name: string;
  mapped_to_field: string | null;
  confidence: number;
  sample_values: string[];
}

type PersonalFlowField =
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'phone'
  | 'company'
  | 'jobTitle'
  | 'notes'
  | 'tags';

interface MappingTableProps {
  mappings: ColumnMapping[];
  isAutoDetecting: boolean;
  editingColumn: string | null;
  fields: { value: PersonalFlowField; label: string; required: boolean }[];
  onEdit: (column: string) => void;
  onChange: (column: string, field: string | null) => void;
  getConfidenceBadge: (confidence: number) => React.ReactNode;
}

export const MappingTable: React.FC<MappingTableProps> = ({
  mappings,
  isAutoDetecting,
  editingColumn,
  fields,
  onEdit,
  onChange,
  getConfidenceBadge,
}) => {
  return (
    <div
      data-testid="column-mapping-interface-table"
      className="border border rounded-lg overflow-hidden bg-card"
    >
      <table className="min-w-full divide-y divide-border">
        <thead className="bg-muted">
          <tr>
            <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
              CSV Column
            </th>
            <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Sample Data
            </th>
            <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Maps To
            </th>
            <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Confidence
            </th>
            <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase tracking-wider">
              Actions
            </th>
          </tr>
        </thead>
        <tbody className="bg-background divide-y divide-border">
          {isAutoDetecting ? (
            <tr className="bg-background">
              <td colSpan={5} className="px-6 py-8 text-center">
                <div className="flex items-center justify-center space-x-2">
                  <LoadingSpinner size="sm" centered={false} />
                  <span className="text-sm text-muted-foreground">
                    Auto-detecting column mappings...
                  </span>
                </div>
              </td>
            </tr>
          ) : (
            mappings.map((mapping) => (
              <MappingTableRow
                key={mapping.csv_column_name}
                mapping={mapping}
                isEditing={editingColumn === mapping.csv_column_name}
                fields={fields}
                onEdit={() => onEdit(mapping.csv_column_name)}
                onChange={(field) => onChange(mapping.csv_column_name, field)}
                getConfidenceBadge={getConfidenceBadge}
              />
            ))
          )}
        </tbody>
      </table>
    </div>
  );
};
