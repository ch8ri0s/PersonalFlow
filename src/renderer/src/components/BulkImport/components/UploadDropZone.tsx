// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Upload, File, CheckCircle } from 'lucide-react';
import { LoadingSpinner } from '../../LoadingSpinner';

interface UploadDropZoneProps {
  isDragging: boolean;
  isUploading: boolean;
  selectedFile: File | null;
  formatFileSize: (size: number) => string;
  onDragEnter: (e: React.DragEvent) => void;
  onDragOver: (e: React.DragEvent) => void;
  onDragLeave: (e: React.DragEvent) => void;
  onDrop: (e: React.DragEvent) => void;
  onFileInput: (e: React.ChangeEvent<HTMLInputElement>) => void;
}

export const UploadDropZone: React.FC<UploadDropZoneProps> = ({
  isDragging,
  isUploading,
  selectedFile,
  formatFileSize,
  onDragEnter,
  onDragOver,
  onDragLeave,
  onDrop,
  onFileInput,
}) => {
  const borderClass = isDragging
    ? 'border-info-600 bg-info-50 dark:bg-info-700/20'
    : 'border hover:border-gray-400 dark:hover:border-gray-500';

  const disabledClass = isUploading ? 'opacity-50 pointer-events-none' : '';

  return (
    <div
      data-testid="csv-upload-zone-dropzone"
      className={`relative border-2 border-dashed rounded-lg p-8 transition-all duration-200 ease-in-out ${borderClass} ${disabledClass}`}
      onDragEnter={onDragEnter}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      <input
        data-testid="csv-upload-zone-input"
        type="file"
        accept=".csv"
        onChange={onFileInput}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
        disabled={isUploading}
      />

      <div className="flex flex-col items-center justify-center space-y-4 text-center">
        {!selectedFile ? (
          <>
            <Upload className="w-12 h-12 text-gray-400" />
            <div>
              <p className="text-lg font-medium text-foreground">
                Drop CSV file here or click to browse
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                Maximum file size: 50MB
              </p>
            </div>
          </>
        ) : (
          <>
            <CheckCircle className="w-12 h-12 text-success-600" />
            <div className="flex items-center space-x-3">
              <File className="w-5 h-5 text-muted-foreground" />
              <div className="text-left">
                <p className="text-sm font-medium text-foreground">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatFileSize(selectedFile.size)}
                </p>
              </div>
            </div>
          </>
        )}
      </div>

      {isUploading && (
        <div className="absolute inset-0 flex items-center justify-center bg-background/80 rounded-lg">
          <div className="flex flex-col items-center space-y-2">
            <LoadingSpinner size="md" centered={false} />
            <p className="text-sm text-muted-foreground">
              Uploading and parsing CSV...
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
