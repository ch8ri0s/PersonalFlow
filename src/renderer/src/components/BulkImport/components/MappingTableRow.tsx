// SPDX-License-Identifier: EUPL-1.2
/**
 * Mapping Table Row Component
 * Single row in the column mapping table with inline editing
 */

import React from 'react';
import { Edit2, Check } from 'lucide-react';

interface ColumnMapping {
  csv_column_name: string;
  mapped_to_field: string | null;
  confidence: number;
  sample_values: string[];
}

interface PersonalFlowField {
  value: string;
  label: string;
  required: boolean;
}

interface MappingTableRowProps {
  mapping: ColumnMapping;
  isEditing: boolean;
  fields: PersonalFlowField[];
  onEdit: () => void;
  onChange: (field: string | null) => void;
  getConfidenceBadge: (confidence: number) => React.ReactNode;
}

export const MappingTableRow: React.FC<MappingTableRowProps> = ({
  mapping,
  isEditing,
  fields,
  onEdit,
  onChange,
  getConfidenceBadge,
}) => {
  const getFieldLabel = (value: string | null): string => {
    if (!value) return "Don't import";
    const field = fields.find((f) => f.value === value);
    return field ? field.label : value;
  };

  return (
    <tr className="bg-background hover:bg-muted/50">
      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-foreground">
        {mapping.csv_column_name}
      </td>
      <td className="px-6 py-4 text-sm text-muted-foreground">
        <div className="max-w-xs truncate">
          {mapping.sample_values.length > 0
            ? mapping.sample_values.join(', ')
            : '-'}
        </div>
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm">
        {isEditing ? (
          <select
            value={mapping.mapped_to_field || ''}
            onChange={(e) => onChange(e.target.value || null)}
            className="block w-full px-3 py-2 border border-transparent rounded-lg bg-transparent text-foreground focus:bg-[var(--surface-subtle)] focus:outline-none"
            autoFocus
          >
            <option value="">Don't import</option>
            {fields.map((field) => (
              <option key={field.value} value={field.value}>
                {field.label}
                {field.required ? ' *' : ''}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-foreground">
            {getFieldLabel(mapping.mapped_to_field)}
          </span>
        )}
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm">
        {getConfidenceBadge(mapping.confidence)}
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm">
        <button onClick={onEdit} className="text-primary hover:text-primary/80">
          {isEditing ? (
            <Check className="w-4 h-4" />
          ) : (
            <Edit2 className="w-4 h-4" />
          )}
        </button>
      </td>
    </tr>
  );
};
