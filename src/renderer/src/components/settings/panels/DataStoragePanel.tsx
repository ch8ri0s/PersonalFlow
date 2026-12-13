// SPDX-License-Identifier: EUPL-1.2
import React, { useState } from 'react';
import { FolderOpen, FolderEdit, Copy, Check, RefreshCw } from 'lucide-react';
import {
  Button,
  Card,
  CardContent,
  Label,
  Skeleton,
  Alert,
  AlertDescription,
} from '../../../ui';
import { useTranslation } from '../../../hooks';
import { useDataStorage } from '../../../hooks/useDataStorage';
import { useNotesStorage } from '../../../hooks/useNotesStorage';
import { DatabaseBackupSection } from './DatabaseBackupSection';

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024)
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export interface DataStoragePanelProps {
  'data-testid'?: string;
}

const DataStoragePanel: React.FC<DataStoragePanelProps> = ({
  'data-testid': dataTestId,
}) => {
  const { tSettings } = useTranslation();
  const {
    databaseInfo,
    isLoading,
    error,
    actionError,
    clearActionError,
    refresh,
    showInFolder,
    copyPath,
  } = useDataStorage();
  const {
    notesInfo,
    isLoading: notesLoading,
    error: notesError,
    actionError: notesActionError,
    clearActionError: clearNotesActionError,
    changePath: changeNotesPath,
    showInFolder: showNotesInFolder,
    copyPath: copyNotesPath,
  } = useNotesStorage();
  const [copied, setCopied] = useState(false);
  const [notesCopied, setNotesCopied] = useState(false);

  const handleCopyPath = async () => {
    const success = await copyPath();
    if (success) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleCopyNotesPath = async () => {
    const success = await copyNotesPath();
    if (success) {
      setNotesCopied(true);
      window.setTimeout(() => setNotesCopied(false), 2000);
    }
  };

  const testId = dataTestId || 'data-storage-panel';

  return (
    <Card data-testid={testId}>
      <CardContent className="space-y-4 pt-6" data-testid={`${testId}-content`}>
        {isLoading && (
          <div className="space-y-3" data-testid={`${testId}-loading`}>
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        )}

        {error && (
          <Alert variant="destructive" data-testid={`${testId}-error`}>
            <AlertDescription>
              {tSettings('databaseInfoError')}
            </AlertDescription>
          </Alert>
        )}

        {!isLoading && !error && databaseInfo && (
          <>
            {/* Database Path */}
            <div className="space-y-1" data-testid={`${testId}-path-section`}>
              <Label className="text-sm font-medium">
                {tSettings('databasePath')}
              </Label>
              <div className="flex items-center gap-2">
                <code
                  className="flex-1 rounded bg-muted px-3 py-2 text-sm font-mono break-all"
                  data-testid={`${testId}-path`}
                >
                  {databaseInfo.databasePath}
                </code>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={handleCopyPath}
                  aria-label={tSettings('copyPath')}
                  data-testid={`${testId}-copy-button`}
                >
                  {copied ? (
                    <Check className="h-4 w-4 text-success-600" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </Button>
              </div>
              {copied && (
                <p
                  className="text-xs text-success-600"
                  data-testid={`${testId}-copied-message`}
                >
                  {tSettings('pathCopied')}
                </p>
              )}
            </div>

            {/* Database Size */}
            <div
              className="flex items-center justify-between"
              data-testid={`${testId}-size-section`}
            >
              <Label className="text-sm font-medium">
                {tSettings('databaseSize')}
              </Label>
              <span
                className="text-sm text-muted-foreground"
                data-testid={`${testId}-size`}
              >
                {formatFileSize(databaseInfo.fileSizeBytes)}
              </span>
            </div>

            {/* Last Modified */}
            <div
              className="flex items-center justify-between"
              data-testid={`${testId}-modified-section`}
            >
              <Label className="text-sm font-medium">
                {tSettings('lastModified')}
              </Label>
              <span
                className="text-sm text-muted-foreground"
                data-testid={`${testId}-modified`}
              >
                {new Date(databaseInfo.lastModified).toLocaleString()}
              </span>
            </div>

            {/* Action Error (non-destructive, shown inline) */}
            {actionError && (
              <Alert
                variant="destructive"
                data-testid={`${testId}-action-error`}
              >
                <AlertDescription className="flex items-center justify-between">
                  <span>{actionError}</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={clearActionError}
                    aria-label={tSettings('dismiss')}
                    data-testid={`${testId}-dismiss-action-error`}
                  >
                    &times;
                  </Button>
                </AlertDescription>
              </Alert>
            )}

            {/* Actions */}
            <div className="flex gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={showInFolder}
                data-testid={`${testId}-show-folder-button`}
              >
                <FolderOpen className="mr-2 h-4 w-4" aria-hidden="true" />
                {tSettings('showInFolder')}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={refresh}
                aria-label={tSettings('refresh')}
                data-testid={`${testId}-refresh-button`}
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </>
        )}

        {/* Database backup (Story 6-3 AC4) */}
        <DatabaseBackupSection testId={testId} />

        {/* Notes Storage Section */}
        <div className="border-t pt-4" data-testid={`${testId}-notes-section`}>
          {notesLoading && (
            <div className="space-y-3" data-testid={`${testId}-notes-loading`}>
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
            </div>
          )}

          {notesError && (
            <Alert variant="destructive" data-testid={`${testId}-notes-error`}>
              <AlertDescription>{tSettings('notesPathError')}</AlertDescription>
            </Alert>
          )}

          {!notesLoading && !notesError && notesInfo && (
            <>
              <div
                className="space-y-1"
                data-testid={`${testId}-notes-path-section`}
              >
                <Label className="text-sm font-medium">
                  {tSettings('notesPath')}
                </Label>
                <p className="text-xs text-muted-foreground">
                  {tSettings('notesPathDescription')}
                </p>
                <div className="flex items-center gap-2 mt-1">
                  <code
                    className="flex-1 rounded bg-muted px-3 py-2 text-sm font-mono break-all"
                    data-testid={`${testId}-notes-path`}
                  >
                    {notesInfo.notesPath}
                  </code>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={handleCopyNotesPath}
                    aria-label={tSettings('copyPath')}
                    data-testid={`${testId}-notes-copy-button`}
                  >
                    {notesCopied ? (
                      <Check className="h-4 w-4 text-success-600" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </Button>
                </div>
                {notesCopied && (
                  <p
                    className="text-xs text-success-600"
                    data-testid={`${testId}-notes-copied-message`}
                  >
                    {tSettings('pathCopied')}
                  </p>
                )}
              </div>

              <p
                className="text-xs text-muted-foreground mt-2"
                data-testid={`${testId}-notes-move-hint`}
              >
                {tSettings('notesPathMoveHint')}
              </p>

              {/* Notes Action Error */}
              {notesActionError && (
                <Alert
                  variant="destructive"
                  data-testid={`${testId}-notes-action-error`}
                >
                  <AlertDescription className="flex items-center justify-between">
                    <span>{notesActionError}</span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={clearNotesActionError}
                      aria-label={tSettings('dismiss')}
                      data-testid={`${testId}-notes-dismiss-action-error`}
                    >
                      &times;
                    </Button>
                  </AlertDescription>
                </Alert>
              )}

              {/* Notes Actions */}
              <div className="flex gap-2 pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={changeNotesPath}
                  data-testid={`${testId}-notes-change-folder-button`}
                >
                  <FolderEdit className="mr-2 h-4 w-4" aria-hidden="true" />
                  {tSettings('changeFolder')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={showNotesInFolder}
                  data-testid={`${testId}-notes-show-folder-button`}
                >
                  <FolderOpen className="mr-2 h-4 w-4" aria-hidden="true" />
                  {tSettings('showInFolder')}
                </Button>
              </div>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
};

export default DataStoragePanel;
