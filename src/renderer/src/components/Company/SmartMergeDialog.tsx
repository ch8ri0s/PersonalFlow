// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { X, GitMerge, Info, RefreshCw } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../../ui';
import { logger } from '../../utils/logger';
import { workflowContactClient } from '../../ipc/clients';
import { FieldComparison } from './FieldComparison';
import { MergeOverview } from './MergeOverview';
import { MergeStrategySelector } from './MergeStrategySelector';
import { MergePreview } from './MergePreview';

interface DuplicateCompany {
  id: string;
  primaryCompany: any;
  duplicateCompany: any;
  confidence: number;
  similarityScore: number;
  conflictFields: string[];
  reasons: string[];
  mergePreview: {
    suggestedMerge: any;
    conflictResolution: Record<
      string,
      {
        primary: any;
        duplicate: any;
        suggested: any;
        reasoning: string;
      }
    >;
  };
}

interface MergeOptions {
  strategy: 'keep_primary' | 'keep_duplicate' | 'merge_all' | 'custom';
  customResolutions?: Record<
    string,
    'primary' | 'duplicate' | 'suggested' | 'custom'
  >;
  customValues?: Record<string, any>;
}

interface SmartMergeDialogProps {
  isOpen: boolean;
  onClose: () => void;
  duplicateData: DuplicateCompany | null;
  onMergeComplete?: (mergedCompany: any) => void;
  'data-testid'?: string;
}

// eslint-disable-next-line max-lines-per-function -- Component is primarily JSX structure
const SmartMergeDialog: React.FC<SmartMergeDialogProps> = ({
  isOpen,
  onClose,
  duplicateData,
  onMergeComplete,
  'data-testid': dataTestId,
}) => {
  const [mergeOptions, setMergeOptions] = React.useState<MergeOptions>({
    strategy: 'merge_all',
  });
  const [customValues, setCustomValues] = React.useState<Record<string, any>>(
    {}
  );
  const [isMerging, setIsMerging] = React.useState(false);

  React.useEffect(() => {
    if (duplicateData && isOpen) {
      // Initialize custom resolutions
      const initialResolutions: Record<
        string,
        'primary' | 'duplicate' | 'custom'
      > = {};
      Object.keys(duplicateData.mergePreview.conflictResolution).forEach(
        (field) => {
          initialResolutions[field] = 'primary'; // Default to primary
        }
      );

      setMergeOptions((prev) => ({
        ...prev,
        customResolutions: initialResolutions,
      }));
    }
  }, [duplicateData, isOpen]);

  const handleMerge = async () => {
    if (!duplicateData) return;

    try {
      setIsMerging(true);

      const result = await workflowContactClient.mergeEntities({
        primaryEntityId: duplicateData.primaryCompany.id,
        duplicateEntityIds: [duplicateData.duplicateCompany.id],
      });

      if (result.success) {
        if (onMergeComplete) {
          onMergeComplete(result.data);
        }
        onClose();
      } else {
        throw new Error(result.error || 'Failed to merge companies');
      }
    } catch (error) {
      logger.error('Failed to merge companies:', { error });
      // Could show error toast here
    } finally {
      setIsMerging(false);
    }
  };

  const updateFieldResolution = (
    field: string,
    resolution: 'primary' | 'duplicate' | 'suggested' | 'custom'
  ) => {
    setMergeOptions((prev) => ({
      ...prev,
      strategy: 'custom',
      customResolutions: {
        ...prev.customResolutions,
        [field]: resolution,
      },
    }));
  };

  const updateCustomValue = (field: string, value: any) => {
    setCustomValues((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  if (!duplicateData) return null;
  const conflictCount = Object.keys(
    duplicateData.mergePreview.conflictResolution
  ).length;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        data-testid={dataTestId || 'smart-merge-dialog'}
        className="max-w-4xl max-h-[80vh] overflow-hidden flex flex-col"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitMerge className="h-5 w-5" /> Smart Company Merge
          </DialogTitle>
          <Button
            data-testid="smart-merge-dialog-close"
            variant="ghost"
            size="sm"
            className="absolute right-4 top-4 hover:bg-info-50 dark:hover:bg-info-700/20"
            onClick={onClose}
            disabled={isMerging}
          >
            <X className="h-4 w-4" />
          </Button>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-6">
          <MergeOverview
            primaryCompany={duplicateData.primaryCompany}
            duplicateCompany={duplicateData.duplicateCompany}
            confidence={duplicateData.confidence}
            conflictCount={conflictCount}
            reasons={duplicateData.reasons}
          />

          <MergeStrategySelector
            strategy={mergeOptions.strategy}
            onStrategyChange={(strategy) =>
              setMergeOptions((prev) => ({ ...prev, strategy }))
            }
          />

          {mergeOptions.strategy === 'custom' && conflictCount > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-info-600" />
                <h3 className="text-sm font-medium">
                  Resolve Data Conflicts ({conflictCount})
                </h3>
              </div>
              {Object.keys(duplicateData.mergePreview.conflictResolution).map(
                (field) => {
                  const conflict =
                    duplicateData.mergePreview.conflictResolution[field];
                  if (!conflict) return null;

                  return (
                    <FieldComparison
                      key={field}
                      field={field}
                      conflict={conflict}
                      primaryCompanyName={duplicateData.primaryCompany.name}
                      duplicateCompanyName={duplicateData.duplicateCompany.name}
                      currentResolution={
                        mergeOptions.customResolutions?.[field] || 'suggested'
                      }
                      customValue={customValues[field]}
                      onResolutionChange={updateFieldResolution}
                      onCustomValueChange={updateCustomValue}
                    />
                  );
                }
              )}
            </div>
          )}

          {mergeOptions.strategy !== 'custom' && (
            <MergePreview
              suggestedMerge={duplicateData.mergePreview.suggestedMerge}
            />
          )}
        </div>

        <div className="flex justify-between pt-4">
          <div className="text-xs text-muted-foreground">
            This action cannot be undone. The duplicate company will be deleted.
          </div>
          <div className="flex gap-2">
            <Button
              data-testid="smart-merge-dialog-cancel"
              variant="outline"
              onClick={onClose}
              disabled={isMerging}
            >
              Cancel
            </Button>
            <Button
              data-testid="smart-merge-dialog-merge"
              onClick={handleMerge}
              disabled={isMerging}
            >
              {isMerging ? (
                <>
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                  Merging...
                </>
              ) : (
                <>
                  <GitMerge className="h-4 w-4 mr-2" />
                  Merge Companies
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default SmartMergeDialog;
