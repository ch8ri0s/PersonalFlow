// SPDX-License-Identifier: EUPL-1.2
export interface ExtractedCompany {
  id: string;
  name: string;
  domain?: string;
  website?: string;
  confidence_score?: number;
  source: string;
  sourceContact: {
    id: string;
    name: string;
    email: string;
  };
  isNew: boolean;
}

export interface ExtractionSummary {
  processed: number;
  extracted: number;
  errors: string[];
}

export type ExtractionStepName = 'extraction' | 'review' | 'complete';

export interface CompanyExtractionDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onExtractionComplete?: () => void;
  'data-testid'?: string;
}
