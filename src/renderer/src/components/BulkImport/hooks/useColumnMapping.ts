// SPDX-License-Identifier: EUPL-1.2
import { useState, useEffect } from 'react';
import { logger } from '../../../utils/logger';
import { bulkImportClient } from '../../../ipc/clients';

interface ColumnMapping {
  csvColumnName: string;
  mappedToField: string | null;
  confidence: number;
  sampleValues: string[];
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
        csvColumnName: m.csvColumnName,
        mappedToField: m.mappedToField,
        confidence: m.confidence,
        sampleValues: getSampleValues(m.csvColumnName),
      }));

      setMappings(detectedMappings);
    } catch (error) {
      logger.error(
        'Auto-detect error:',
        error instanceof Error ? error : { error }
      );
      setAutoDetectError((error as Error).message);

      const fallbackMappings: ColumnMapping[] = csvColumns.map((col) => ({
        csvColumnName: col,
        mappedToField: null,
        confidence: 0,
        sampleValues: getSampleValues(col),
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
        m.csvColumnName === csvColumn
          ? { ...m, mappedToField: newField, confidence: newField ? 100 : 0 }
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
