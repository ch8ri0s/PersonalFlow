// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Zap } from 'lucide-react';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  RadioGroup,
  RadioGroupItem,
  Label,
} from '../../ui';

interface MergeStrategySelectorProps {
  strategy: 'keep_primary' | 'keep_duplicate' | 'merge_all' | 'custom';
  onStrategyChange: (
    strategy: 'keep_primary' | 'keep_duplicate' | 'merge_all' | 'custom'
  ) => void;
}

 
export const MergeStrategySelector: React.FC<MergeStrategySelectorProps> = ({
  strategy,
  onStrategyChange,
}) => {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Merge Strategy</CardTitle>
      </CardHeader>
      <CardContent>
        <RadioGroup
          value={strategy}
          onValueChange={(value) => onStrategyChange(value as any)}
        >
          <div className="space-y-3">
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="merge_all" id="merge-all" />
              <Label htmlFor="merge-all" className="flex items-center gap-2">
                <Zap className="h-4 w-4 text-blue-500" />
                <span>Use AI Suggestions (Recommended)</span>
              </Label>
            </div>

            <div className="flex items-center space-x-2">
              <RadioGroupItem value="keep_primary" id="keep-primary" />
              <Label htmlFor="keep-primary">Keep Primary Company Data</Label>
            </div>

            <div className="flex items-center space-x-2">
              <RadioGroupItem value="keep_duplicate" id="keep-duplicate" />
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
  );
};
