// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { CheckCircle, AlertTriangle } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, Badge } from '../../ui';

interface CompanyData {
  name: string;
  domain?: string;
  industry?: string;
}

interface MergeOverviewProps {
  primaryCompany: CompanyData;
  duplicateCompany: CompanyData;
  confidence: number;
  conflictCount: number;
  reasons: string[];
}

export const MergeOverview: React.FC<MergeOverviewProps> = ({
  primaryCompany,
  duplicateCompany,
  confidence,
  conflictCount,
  reasons,
}) => {
  return (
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
              <h3 className="font-medium">{primaryCompany.name}</h3>
            </div>
            <div className="text-sm text-muted-foreground space-y-1">
              {primaryCompany.domain && (
                <div>Domain: {primaryCompany.domain}</div>
              )}
              {primaryCompany.industry && (
                <div>Industry: {primaryCompany.industry}</div>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="text-xs">
                Duplicate
              </Badge>
              <h3 className="font-medium">{duplicateCompany.name}</h3>
            </div>
            <div className="text-sm text-muted-foreground space-y-1">
              {duplicateCompany.domain && (
                <div>Domain: {duplicateCompany.domain}</div>
              )}
              {duplicateCompany.industry && (
                <div>Industry: {duplicateCompany.industry}</div>
              )}
            </div>
          </div>
        </div>

        <div className="mt-4 pt-4">
          <div className="flex items-center justify-between text-sm">
            <div className="flex items-center gap-2">
              <CheckCircle className="h-4 w-4 text-success-600" />
              <span>Similarity: {confidence}%</span>
            </div>
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-warning-600" />
              <span>{conflictCount} conflicts to resolve</span>
            </div>
          </div>
          <div className="mt-2">
            <div className="text-xs text-muted-foreground mb-1">
              Similarity based on:
            </div>
            <div className="flex flex-wrap gap-1">
              {reasons.map((reason, index) => (
                <Badge key={index} variant="outline" className="text-xs">
                  {reason}
                </Badge>
              ))}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};
