// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect } from 'react';
import { logger } from '../../../utils/logger';
import { bulkImportClient } from '../../../ipc/clients';

interface ColumnMapping {
  csv_column_name: string;
  mapped_to_field: string | null;
  confidence: number;
  sample_values: string[];
}

interface UseColumnMappingProps {
  csvColumns: string[];
  previewRows: Array<Record<string, string>>;
}

export const useColumnMapping = ({
  csvColumns,
  previewRows,
}: UseColumnMappingProps) => {
  const [mappings, setMappings] = useState<ColumnMapping[]>([]);
  const [isAutoDetecting, setIsAutoDetecting] = useState(false);
  const [autoDetectError, setAutoDetectError] = useState<string | null>(null);
  const [editingColumn, setEditingColumn] = useState<string | null>(null);

  const getSampleValues = (csvColumn: string): string[] => {
    return previewRows
      .slice(0, 3)
      .map((row) => row[csvColumn] || '')
      .filter((val) => val.length > 0);
  };

  const autoDetectMappings = async () => {
    setIsAutoDetecting(true);
    setAutoDetectError(null);

    try {
      const result = await bulkImportClient['auto-detect-mappings']({
        csvColumns,
      });

      if (!result.success) {
        throw new Error(result.error || 'Failed to auto-detect mappings');
      }

      const resultData = result.data as any;
      const mappingsArray = Array.isArray(resultData)
        ? resultData
        : resultData?.mappings || [];

      // bulkImportClient transforms response keys to camelCase
      const detectedMappings: ColumnMapping[] = mappingsArray.map((m: any) => ({
        csv_column_name: m.csvColumnName || m.csv_column_name,
        mapped_to_field: m.mappedToField ?? m.mapped_to_field,
        confidence: m.confidence,
        sample_values: getSampleValues(m.csvColumnName || m.csv_column_name),
      }));

      setMappings(detectedMappings);
    } catch (error) {
      logger.error(
        'Auto-detect error:',
        error instanceof Error ? error : { error }
      );
      setAutoDetectError((error as Error).message);

      const fallbackMappings: ColumnMapping[] = csvColumns.map((col) => ({
        csv_column_name: col,
        mapped_to_field: null,
        confidence: 0,
        sample_values: getSampleValues(col),
      }));
      setMappings(fallbackMappings);
    } finally {
      setIsAutoDetecting(false);
    }
  };

  // Auto-detect on mount
  useEffect(() => {
    autoDetectMappings();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleMappingChange = (csvColumn: string, newField: string | null) => {
    setMappings((prev) =>
      prev.map((m) =>
        m.csv_column_name === csvColumn
          ? { ...m, mapped_to_field: newField, confidence: newField ? 100 : 0 }
          : m
      )
    );
    setEditingColumn(null);
  };

  const handleEditToggle = (csvColumn: string) => {
    setEditingColumn(editingColumn === csvColumn ? null : csvColumn);
  };

  return {
    mappings,
    isAutoDetecting,
    autoDetectError,
    editingColumn,
    autoDetectMappings,
    handleMappingChange,
    handleEditToggle,
  };
};
