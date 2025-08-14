import React from 'react';
import {
  X,
  GitMerge,
  CheckCircle,
  AlertTriangle,
  Info,
  RefreshCw,
  Zap,
} from 'lucide-react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Badge,
  RadioGroup,
  RadioGroupItem,
  Label,
  Input,
  Textarea,
} from '../../ui';
import { logger } from '../../utils/logger';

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
  customResolutions?: Record<string, 'primary' | 'duplicate' | 'custom'>;
  customValues?: Record<string, any>;
}

interface SmartMergeDialogProps {
  isOpen: boolean;
  onClose: () => void;
  duplicateData: DuplicateCompany | null;
  onMergeComplete?: (mergedCompany: any) => void;
}

const SmartMergeDialog: React.FC<SmartMergeDialogProps> = ({
  isOpen,
  onClose,
  duplicateData,
  onMergeComplete,
}) => {
  const [mergeOptions, setMergeOptions] = React.useState<MergeOptions>({
    strategy: 'merge_all',
  });
  const [customValues, setCustomValues] = React.useState<Record<string, any>>(
    {}
  );
  const [isMerging, setIsMerging] = React.useState(false);
  const [preview, setPreview] = React.useState<any>(null);

  React.useEffect(() => {
    if (duplicateData && isOpen) {
      // Initialize preview with AI suggestions
      setPreview(duplicateData.mergePreview);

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

      const result = await window.api['company:mergeDuplicates'](
        duplicateData.primaryCompany.id,
        duplicateData.duplicateCompany.id,
        {
          ...mergeOptions,
          customValues,
        }
      );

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
    resolution: 'primary' | 'duplicate' | 'custom'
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

  const getFieldValue = (
    field: string,
    source: 'primary' | 'duplicate' | 'suggested'
  ) => {
    if (!duplicateData) return '';

    const conflict = duplicateData.mergePreview.conflictResolution[field];
    if (!conflict) return '';

    switch (source) {
      case 'primary':
        return conflict.primary;
      case 'duplicate':
        return conflict.duplicate;
      case 'suggested':
        return conflict.suggested;
      default:
        return '';
    }
  };

  const renderFieldComparison = (field: string) => {
    if (!duplicateData) return null;
    const conflict = duplicateData.mergePreview.conflictResolution[field];
    if (!conflict) return null;
    const currentResolution =
      mergeOptions.customResolutions?.[field] || 'suggested';
    const customValue = customValues[field];

    return (
      <Card key={field} className="mb-4">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center justify-between">
            <span className="capitalize">{field.replace(/_/g, ' ')}</span>
            <Badge variant="outline" className="text-xs">
              Conflict
            </Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-900)]/20 p-3 rounded-md">
            <div className="flex items-center gap-2 mb-1">
              <Zap className="h-3 w-3 text-[var(--color-brand-600)]" />
              <span className="text-xs font-medium text-[var(--color-brand-800)] dark:text-[var(--color-brand-200)]">
                AI Suggestion
              </span>
            </div>
            <p className="text-xs text-[var(--color-brand-700)] dark:text-[var(--color-brand-300)]">
              {conflict.reasoning}
            </p>
          </div>
          <RadioGroup
            value={currentResolution}
            onValueChange={(value) =>
              updateFieldResolution(field, value as any)
            }
          >
            <div className="space-y-3">
              <div className="flex items-start space-x-2">
                <RadioGroupItem value="primary" id={`${field}-primary`} />
                <div className="flex-1 space-y-1">
                  <Label
                    htmlFor={`${field}-primary`}
                    className="text-sm font-medium"
                  >
                    Keep Primary ({duplicateData.primaryCompany.name})
                  </Label>
                  <div className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] bg-[var(--surface-subtle)] dark:bg-[var(--color-gray-800)] p-2 rounded">
                    {conflict.primary || (
                      <em className="text-[var(--color-gray-400)]">Empty</em>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-start space-x-2">
                <RadioGroupItem value="duplicate" id={`${field}-duplicate`} />
                <div className="flex-1 space-y-1">
                  <Label
                    htmlFor={`${field}-duplicate`}
                    className="text-sm font-medium"
                  >
                    Keep Duplicate ({duplicateData.duplicateCompany.name})
                  </Label>
                  <div className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] bg-[var(--surface-subtle)] dark:bg-[var(--color-gray-800)] p-2 rounded">
                    {conflict.duplicate || (
                      <em className="text-[var(--color-gray-400)]">Empty</em>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-start space-x-2">
                <RadioGroupItem value="suggested" id={`${field}-suggested`} />
                <div className="flex-1 space-y-1">
                  <Label
                    htmlFor={`${field}-suggested`}
                    className="text-sm font-medium flex items-center gap-1"
                  >
                    <Zap className="h-3 w-3 text-[var(--color-brand-500)]" />{' '}
                    Use AI Suggestion
                  </Label>
                  <div className="text-sm text-[var(--color-gray-600)] dark:text-[var(--color-gray-400)] bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-900)]/20 p-2 rounded border border-[var(--color-brand-200)] dark:border-[var(--color-brand-800)]">
                    {conflict.suggested || (
                      <em className="text-[var(--color-gray-400)]">Empty</em>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-start space-x-2">
                <RadioGroupItem value="custom" id={`${field}-custom`} />
                <div className="flex-1 space-y-2">
                  <Label
                    htmlFor={`${field}-custom`}
                    className="text-sm font-medium"
                  >
                    Custom Value
                  </Label>
                  {field === 'description' ? (
                    <Textarea
                      placeholder="Enter custom description..."
                      value={customValue || ''}
                      onChange={(e) => updateCustomValue(field, e.target.value)}
                      className="text-sm"
                      rows={3}
                    />
                  ) : (
                    <Input
                      placeholder={`Enter custom ${field}...`}
                      value={customValue || ''}
                      onChange={(e) => updateCustomValue(field, e.target.value)}
                      className="text-sm"
                    />
                  )}
                </div>
              </div>
            </div>
          </RadioGroup>
        </CardContent>
      </Card>
    );
  };

  if (!duplicateData) return null;
  const conflictCount = Object.keys(
    duplicateData.mergePreview.conflictResolution
  ).length;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl max-h-[80vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <GitMerge className="h-5 w-5" /> Smart Company Merge
          </DialogTitle>
          <Button
            variant="ghost"
            size="sm"
            className="absolute right-4 top-4 hover:bg-blue-50 dark:hover:bg-blue-900/20"
            onClick={onClose}
            disabled={isMerging}
          >
            <X className="h-4 w-4" />
          </Button>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Merge Overview</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 gap-6">
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="default" className="text-xs">
                      Primary
                    </Badge>
                    <h3 className="font-medium">
                      {duplicateData.primaryCompany.name}
                    </h3>
                  </div>
                  <div className="text-sm text-gray-600 dark:text-gray-400 space-y-1">
                    {duplicateData.primaryCompany.domain && (
                      <div>Domain: {duplicateData.primaryCompany.domain}</div>
                    )}
                    {duplicateData.primaryCompany.industry && (
                      <div>
                        Industry: {duplicateData.primaryCompany.industry}
                      </div>
                    )}
                  </div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="text-xs">
                      Duplicate
                    </Badge>
                    <h3 className="font-medium">
                      {duplicateData.duplicateCompany.name}
                    </h3>
                  </div>
                  <div className="text-sm text-gray-600 dark:text-gray-400 space-y-1">
                    {duplicateData.duplicateCompany.domain && (
                      <div>Domain: {duplicateData.duplicateCompany.domain}</div>
                    )}
                    {duplicateData.duplicateCompany.industry && (
                      <div>
                        Industry: {duplicateData.duplicateCompany.industry}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-4 pt-4">
                <div className="flex items-center justify-between text-sm">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>Similarity: {duplicateData.confidence}%</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-yellow-600" />
                    <span>{conflictCount} conflicts to resolve</span>
                  </div>
                </div>
                <div className="mt-2">
                  <div className="text-xs text-gray-600 dark:text-gray-400 mb-1">
                    Similarity based on:
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {duplicateData.reasons.map((reason, index) => (
                      <Badge key={index} variant="subtle" className="text-xs">
                        {reason}
                      </Badge>
                    ))}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-sm">Merge Strategy</CardTitle>
            </CardHeader>
            <CardContent>
              <RadioGroup
                value={mergeOptions.strategy}
                onValueChange={(value) =>
                  setMergeOptions((prev) => ({
                    ...prev,
                    strategy: value as any,
                  }))
                }
              >
                <div className="space-y-3">
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="merge_all" id="merge-all" />
                    <Label
                      htmlFor="merge-all"
                      className="flex items-center gap-2"
                    >
                      <Zap className="h-4 w-4 text-blue-500" />
                      <span>Use AI Suggestions (Recommended)</span>
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="keep_primary" id="keep-primary" />
                    <Label htmlFor="keep-primary">
                      Keep Primary Company Data
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem
                      value="keep_duplicate"
                      id="keep-duplicate"
                    />
                    <Label htmlFor="keep-duplicate">
                      Keep Duplicate Company Data
                    </Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="custom" id="custom" />
                    <Label htmlFor="custom">
                      Custom Resolution (Resolve Each Conflict)
                    </Label>
                  </div>
                </div>
              </RadioGroup>
            </CardContent>
          </Card>

          {mergeOptions.strategy === 'custom' && conflictCount > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <Info className="h-4 w-4 text-blue-600" />
                <h3 className="text-sm font-medium">
                  Resolve Data Conflicts ({conflictCount})
                </h3>
              </div>
              {Object.keys(duplicateData.mergePreview.conflictResolution).map(
                renderFieldComparison
              )}
            </div>
          )}

          {mergeOptions.strategy !== 'custom' && (
            <Card>
              <CardHeader>
                <CardTitle className="text-sm">Merge Preview</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2 text-sm">
                  <div>
                    <strong>Name:</strong>{' '}
                    {duplicateData.mergePreview.suggestedMerge.name}
                  </div>
                  {duplicateData.mergePreview.suggestedMerge.domain && (
                    <div>
                      <strong>Domain:</strong>{' '}
                      {duplicateData.mergePreview.suggestedMerge.domain}
                    </div>
                  )}
                  {duplicateData.mergePreview.suggestedMerge.industry && (
                    <div>
                      <strong>Industry:</strong>{' '}
                      {duplicateData.mergePreview.suggestedMerge.industry}
                    </div>
                  )}
                  {duplicateData.mergePreview.suggestedMerge.sector && (
                    <div>
                      <strong>Sector:</strong>{' '}
                      {duplicateData.mergePreview.suggestedMerge.sector}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        <div className="flex justify-between pt-4">
          <div className="text-xs text-gray-600 dark:text-gray-400">
            This action cannot be undone. The duplicate company will be deleted.
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={onClose} disabled={isMerging}>
              Cancel
            </Button>
            <Button onClick={handleMerge} disabled={isMerging}>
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
