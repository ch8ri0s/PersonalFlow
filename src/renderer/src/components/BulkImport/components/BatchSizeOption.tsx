// SPDX-License-Identifier: EUPL-1.2
import React, { useId } from 'react';
import { Layers } from 'lucide-react';

interface BatchSizeOptionProps {
  batchSize: number;
  onChange: (value: number) => void;
}

export const BatchSizeOption: React.FC<BatchSizeOptionProps> = ({
  batchSize,
  onChange,
}) => {
  const selectId = useId();
  return (
    <div>
      <div className="flex items-center mb-2">
        <Layers className="w-4 h-4 mr-2 text-muted-foreground" />
        <label
          htmlFor={selectId}
          className="font-medium text-sm text-foreground"
        >
          Batch Size
        </label>
      </div>
      <p className="text-xs text-muted-foreground mb-2">
        Number of contacts to process at once. Larger batches are faster but use
        more memory.
      </p>
      <select
        id={selectId}
        data-testid="import-options-panel-batch-size"
        value={batchSize}
        onChange={(e) => onChange(parseInt(e.target.value))}
        className="w-full px-3 py-2 border border-transparent rounded-lg text-sm bg-transparent text-foreground focus:bg-[var(--surface-subtle)] focus:outline-none"
      >
        <option value={50}>50 (Slower, less memory)</option>
        <option value={100}>100 (Recommended)</option>
        <option value={200}>200 (Faster, more memory)</option>
        <option value={500}>500 (Fastest, high memory)</option>
      </select>
    </div>
  );
};
