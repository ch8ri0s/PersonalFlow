// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Zap } from 'lucide-react';
import {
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

interface ConflictData {
  primary: any;
  duplicate: any;
  suggested: any;
  reasoning: string;
}

interface FieldComparisonProps {
  field: string;
  conflict: ConflictData;
  primaryCompanyName: string;
  duplicateCompanyName: string;
  currentResolution: 'primary' | 'duplicate' | 'suggested' | 'custom';
  customValue?: any;
  onResolutionChange: (
    field: string,
    resolution: 'primary' | 'duplicate' | 'suggested' | 'custom'
  ) => void;
  onCustomValueChange: (field: string, value: any) => void;
}

export const FieldComparison: React.FC<FieldComparisonProps> = ({
  field,
  conflict,
  primaryCompanyName,
  duplicateCompanyName,
  currentResolution,
  customValue,
  onResolutionChange,
  onCustomValueChange,
}) => {
  return (
    <Card className="mb-4">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center justify-between">
          <span className="capitalize">{field.replace(/_/g, ' ')}</span>
          <Badge variant="outline" className="text-xs">
            Conflict
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="bg-action-accent p-3 rounded-md">
          <div className="flex items-center gap-2 mb-1">
            <Zap className="h-3 w-3 text-action-primary" />
            <span className="text-xs font-medium text-action-primary">
              AI Suggestion
            </span>
          </div>
          <p className="text-xs text-action-primary">{conflict.reasoning}</p>
        </div>
        <RadioGroup
          value={currentResolution}
          onValueChange={(value) => onResolutionChange(field, value as any)}
        >
          <div className="space-y-3">
            <div className="flex items-start space-x-2">
              <RadioGroupItem value="primary" id={`${field}-primary`} />
              <div className="flex-1 space-y-1">
                <Label
                  htmlFor={`${field}-primary`}
                  className="text-sm font-medium"
                >
                  Keep Primary ({primaryCompanyName})
                </Label>
                <div className="text-sm text-muted-foreground bg-muted p-2 rounded">
                  {conflict.primary || (
                    <em className="text-muted-foreground">Empty</em>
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
                  Keep Duplicate ({duplicateCompanyName})
                </Label>
                <div className="text-sm text-muted-foreground bg-muted p-2 rounded">
                  {conflict.duplicate || (
                    <em className="text-muted-foreground">Empty</em>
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
                  <Zap className="h-3 w-3 text-action-primary" /> Use AI
                  Suggestion
                </Label>
                <div className="text-sm text-muted-foreground bg-action-accent p-2 rounded border border-action-primary">
                  {conflict.suggested || (
                    <em className="text-muted-foreground">Empty</em>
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
                    onChange={(e) => onCustomValueChange(field, e.target.value)}
                    className="text-sm"
                    rows={3}
                  />
                ) : (
                  <Input
                    placeholder={`Enter custom ${field}...`}
                    value={customValue || ''}
                    onChange={(e) => onCustomValueChange(field, e.target.value)}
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
