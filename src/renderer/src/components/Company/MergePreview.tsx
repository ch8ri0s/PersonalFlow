// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '../../ui';

interface SuggestedMergeData {
  name: string;
  domain?: string;
  industry?: string;
  sector?: string;
}

interface MergePreviewProps {
  suggestedMerge: SuggestedMergeData;
}

export const MergePreview: React.FC<MergePreviewProps> = ({
  suggestedMerge,
}) => {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm">Merge Preview</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-2 text-sm">
          <div>
            <strong>Name:</strong> {suggestedMerge.name}
          </div>
          {suggestedMerge.domain && (
            <div>
              <strong>Domain:</strong> {suggestedMerge.domain}
            </div>
          )}
          {suggestedMerge.industry && (
            <div>
              <strong>Industry:</strong> {suggestedMerge.industry}
            </div>
          )}
          {suggestedMerge.sector && (
            <div>
              <strong>Sector:</strong> {suggestedMerge.sector}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
