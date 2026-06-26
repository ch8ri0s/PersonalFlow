// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Globe, Mail, User } from 'lucide-react';
import { Checkbox, Badge } from '../../../ui';
import { getConfidenceColor, getConfidenceLabel } from './confidence';
import type { ExtractedCompany } from './types';

interface CompanyReviewCardProps {
  company: ExtractedCompany;
  isSelected: boolean;
  onToggle: (companyId: string) => void;
}

const CompanyReviewCard: React.FC<CompanyReviewCardProps> = ({
  company,
  isSelected,
  onToggle,
}) => (
  <div
    className={`border rounded-lg p-3 space-y-2 transition-colors ${
      isSelected
        ? 'border-primary bg-primary/5'
        : 'border-border hover:border-primary/50'
    }`}
  >
    <div className="flex items-start gap-3">
      <Checkbox
        checked={isSelected}
        onCheckedChange={() => onToggle(company.id)}
        className="mt-1"
      />

      <div className="flex-1 space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="font-medium">{company.name}</h4>
          <Badge
            variant="outline"
            className={`text-xs ${getConfidenceColor(company.confidence_score)} text-white border-0`}
          >
            {getConfidenceLabel(company.confidence_score)}
          </Badge>
        </div>

        <div className="grid grid-cols-1 gap-1 text-sm text-muted-foreground">
          {company.domain && (
            <div className="flex items-center gap-1">
              <Globe className="w-3 h-3" />
              <span>{company.domain}</span>
            </div>
          )}

          <div className="flex items-center gap-1">
            <Mail className="w-3 h-3" />
            <span>Source: {company.source}</span>
          </div>

          <div className="flex items-center gap-1">
            <User className="w-3 h-3" />
            <span>{company.sourceContact.name}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
);

export default CompanyReviewCard;
