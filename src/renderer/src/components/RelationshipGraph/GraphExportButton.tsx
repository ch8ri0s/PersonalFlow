// SPDX-License-Identifier: EUPL-1.2
/**
 * @fileoverview GraphExportButton - Export graph to various formats
 * @module components/RelationshipGraph/GraphExportButton
 */

import React, { useState } from 'react';
import { Download, Image, FileJson, FileImage } from 'lucide-react';
import { Panel } from '@xyflow/react';

/**
 * Export format types
 */
export type ExportFormat = 'png' | 'svg' | 'json';

/**
 * Props for GraphExportButton component
 *
 * @interface GraphExportButtonProps
 * @property {function} onExport - Callback when export is triggered
 * @property {boolean} [disabled] - Whether export is disabled
 * @property {string} [fileName] - Default filename for exports
 */
export interface GraphExportButtonProps {
  onExport: (format: ExportFormat) => void;
  disabled?: boolean;
  fileName?: string;
}

/**
 * Export options configuration
 */
const EXPORT_OPTIONS: Array<{
  format: ExportFormat;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  description: string;
}> = [
  {
    format: 'png',
    label: 'PNG Image',
    icon: Image,
    description: 'Export as PNG image',
  },
  {
    format: 'svg',
    label: 'SVG Vector',
    icon: FileImage,
    description: 'Export as scalable SVG',
  },
  {
    format: 'json',
    label: 'JSON Data',
    icon: FileJson,
    description: 'Export graph data as JSON',
  },
];

/**
 * GraphExportButton Component
 *
 * Provides export functionality for the graph visualization.
 * Supports PNG, SVG, and JSON export formats.
 *
 * @component
 * @param {GraphExportButtonProps} props - Component properties
 * @returns {React.ReactElement} Export button UI
 *
 * @example
 * ```tsx
 * <GraphExportButton
 *   onExport={(format) => handleExport(format)}
 *   fileName="knowledge-graph"
 * />
 * ```
 */
export const GraphExportButton: React.FC<GraphExportButtonProps> = ({
  onExport,
  disabled = false,
  fileName = 'knowledge-graph',
}) => {
  const [isOpen, setIsOpen] = useState(false);

  const handleExport = (format: ExportFormat) => {
    onExport(format);
    setIsOpen(false);
  };

  return (
    <Panel
      position="bottom-right"
      className="bg-background/95 backdrop-blur-sm rounded-lg border shadow-lg"
    >
      <div className="relative">
        {/* Main export button */}
        <button
          onClick={() => setIsOpen(!isOpen)}
          disabled={disabled}
          className={`
            flex items-center gap-2 px-4 py-2 rounded-md text-sm font-medium transition-all
            ${
              disabled
                ? 'opacity-50 cursor-not-allowed bg-muted text-muted-foreground'
                : 'bg-primary text-primary-foreground hover:bg-primary/90 cursor-pointer'
            }
          `}
          aria-label="Export graph"
          aria-haspopup="menu"
          aria-expanded={isOpen}
        >
          <Download className="h-4 w-4" />
          <span>Export</span>
        </button>

        {/* Export format dropdown */}
        {isOpen && !disabled && (
          <div
            className="absolute bottom-full mb-2 right-0 bg-background border rounded-lg shadow-lg overflow-hidden min-w-[180px]"
            role="menu"
          >
            {EXPORT_OPTIONS.map((option) => {
              const Icon = option.icon;

              return (
                <button
                  key={option.format}
                  onClick={() => handleExport(option.format)}
                  className="flex items-center gap-3 w-full px-4 py-3 text-sm text-foreground hover:bg-muted transition-colors text-left"
                  role="menuitem"
                  title={option.description}
                >
                  <Icon className="h-4 w-4 text-muted-foreground" />
                  <div className="flex flex-col">
                    <span className="font-medium">{option.label}</span>
                    <span className="text-xs text-muted-foreground">
                      {fileName}.{option.format}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Click outside to close */}
      {isOpen && (
        <div
          className="fixed inset-0 z-[-1]"
          onClick={() => setIsOpen(false)}
          aria-hidden="true"
        />
      )}
    </Panel>
  );
};
