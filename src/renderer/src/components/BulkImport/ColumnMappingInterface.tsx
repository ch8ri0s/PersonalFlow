// SPDX-License-Identifier: EUPL-1.2
/**
 * Column Mapping Interface Component
 *
 * Allows users to map CSV columns to PersonalFlow fields
 * Features:
 * - Auto-detection with confidence scores
 * - Manual override via dropdowns
 * - Preview of sample data
 * - Validation before proceeding
 *
 * Feature: 001-csv-bulk-import (T049-T055)
 */

import React from 'react';
import { useMappingValidation } from './hooks/useMappingValidation';
import { useColumnMapping } from './hooks/useColumnMapping';
import { useConfidenceBadge } from './hooks/useConfidenceBadge';
import { MappingHeader } from './components/MappingHeader';
import { MappingAlerts } from './components/MappingAlerts';
import { MappingTable } from './components/MappingTable';
import { MappingSummary } from './components/MappingSummary';
import { MappingNavigation } from './components/MappingNavigation';

interface ColumnMapping {
  csv_column_name: string;
  mapped_to_field: string | null;
  confidence: number;
  sample_values: string[];
}

interface ColumnMappingInterfaceProps {
  csvColumns: string[];
  previewRows: Array<Record<string, string>>;
  onMappingsConfigured: (mappings: ColumnMapping[]) => void;
  onBack: () => void;
  'data-testid'?: string;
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

const PERSONALFLOW_FIELDS: {
  value: PersonalFlowField;
  label: string;
  required: boolean;
}[] = [
  { value: 'firstName', label: 'First Name', required: true },
  { value: 'lastName', label: 'Last Name', required: false },
  { value: 'email', label: 'Email', required: false },
  { value: 'phone', label: 'Phone', required: false },
  { value: 'company', label: 'Company', required: false },
  { value: 'jobTitle', label: 'Job Title', required: false },
  { value: 'notes', label: 'Notes', required: false },
  { value: 'tags', label: 'Tags', required: false },
];

export const ColumnMappingInterface: React.FC<ColumnMappingInterfaceProps> = ({
  csvColumns,
  previewRows,
  onMappingsConfigured,
  onBack,
  'data-testid': dataTestId,
}) => {
  const {
    mappings,
    isAutoDetecting,
    autoDetectError,
    editingColumn,
    autoDetectMappings,
    handleMappingChange,
    handleEditToggle,
  } = useColumnMapping({ csvColumns, previewRows });

  const validation = useMappingValidation(mappings);
  const { getConfidenceBadge } = useConfidenceBadge();

  const handleNext = () => {
    if (!validation.valid) {
      alert(`Please fix mapping issues:\n${validation.warnings.join('\n')}`);
      return;
    }
    onMappingsConfigured(mappings);
  };

  return (
    <div
      data-testid={dataTestId || 'column-mapping-interface'}
      className="space-y-6"
    >
      <MappingHeader
        isAutoDetecting={isAutoDetecting}
        onRedetect={autoDetectMappings}
      />

      <MappingAlerts
        autoDetectError={autoDetectError}
        validationWarnings={validation.warnings}
        isValid={validation.valid}
      />

      <MappingTable
        mappings={mappings}
        isAutoDetecting={isAutoDetecting}
        editingColumn={editingColumn}
        fields={PERSONALFLOW_FIELDS}
        onEdit={handleEditToggle}
        onChange={handleMappingChange}
        getConfidenceBadge={getConfidenceBadge}
      />

      <MappingSummary mappings={mappings} />

      <MappingNavigation
        isValid={validation.valid}
        onBack={onBack}
        onNext={handleNext}
      />
    </div>
  );
};
