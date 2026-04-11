// SPDX-License-Identifier: EUPL-1.2
/* eslint-disable max-lines, max-lines-per-function */
import React, { useState, useCallback, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  Button,
  Checkbox,
  Badge,
} from '../../ui';
import {
  Building2,
  Globe,
  Mail,
  CheckCircle2,
  Loader2,
  AlertCircle,
  User,
} from 'lucide-react';
import { logger } from '../../utils/logger';
import { useToast } from '../../hooks/app/useToast';
import { companyClient } from '../../ipc/clients';

interface ExtractedCompany {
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

interface ExtractionSummary {
  processed: number;
  extracted: number;
  errors: string[];
}

interface CompanyExtractionDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onExtractionComplete?: () => void;
  'data-testid'?: string;
}

const CompanyExtractionDialog: React.FC<CompanyExtractionDialogProps> = ({
  isOpen,
  onClose,
  onExtractionComplete,
  'data-testid': dataTestId,
}) => {
  const toast = useToast();
  const [isExtracting, setIsExtracting] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [extractedCompanies, setExtractedCompanies] = useState<
    ExtractedCompany[]
  >([]);
  const [selectedCompanies, setSelectedCompanies] = useState<Set<string>>(
    new Set()
  );
  const [extractionSummary, setExtractionSummary] =
    useState<ExtractionSummary | null>(null);
  const [currentStep, setCurrentStep] = useState<
    'extraction' | 'review' | 'complete'
  >('extraction');

  // Reset state when dialog opens
  useEffect(() => {
    if (isOpen) {
      setCurrentStep('extraction');
      setExtractedCompanies([]);
      setSelectedCompanies(new Set());
      setExtractionSummary(null);
      setIsExtracting(false);
      setIsCreating(false);
    }
  }, [isOpen]);

  const handleExtractCompanies = useCallback(async () => {
    try {
      setIsExtracting(true);
      logger.info('Starting company extraction for review...');

      const response = (await companyClient.extractCompaniesForReview()) as any;

      if (response.success) {
        const { extractedCompanies: companies, summary } = response.data;

        setExtractedCompanies(companies || []);
        setExtractionSummary(summary);

        // Pre-select all companies
        const allIds = new Set(
          companies?.map((c: ExtractedCompany) => c.id) || []
        ) as Set<string>;
        setSelectedCompanies(allIds);

        setCurrentStep('review');

        logger.info('Company extraction completed', {
          extractedCount: companies?.length || 0,
          summary,
        });

        if (companies?.length === 0) {
          toast.success('No new companies found to extract');
        } else {
          toast.success(
            `Found ${companies.length} new companies ready for review`
          );
        }
      } else {
        throw new Error(response.error || 'Failed to extract companies');
      }
    } catch (error) {
      logger.error('Company extraction failed:', error as any);
      toast.error(
        `Company extraction failed: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    } finally {
      setIsExtracting(false);
    }
  }, [toast]);

  const handleToggleCompany = useCallback((companyId: string) => {
    setSelectedCompanies((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(companyId)) {
        newSet.delete(companyId);
      } else {
        newSet.add(companyId);
      }
      return newSet;
    });
  }, []);

  const handleSelectAll = useCallback(() => {
    const allIds = new Set(extractedCompanies.map((c) => c.id));
    setSelectedCompanies(allIds);
  }, [extractedCompanies]);

  const handleDeselectAll = useCallback(() => {
    setSelectedCompanies(new Set());
  }, []);

  const handleCreateSelected = useCallback(async () => {
    if (selectedCompanies.size === 0) {
      toast.error('Please select at least one company to create');
      return;
    }

    try {
      setIsCreating(true);

      const companiesToCreate = extractedCompanies.filter((c) =>
        selectedCompanies.has(c.id)
      );

      logger.info('Creating selected companies...', {
        count: companiesToCreate.length,
      });

      const response = (await companyClient.batchCreateCompanies(
        companiesToCreate
      )) as any;

      if (response.success) {
        const { created, errors, createdCompanies } = response.data;

        setCurrentStep('complete');

        logger.info('Batch company creation completed', {
          created,
          errors: errors.length,
          createdCompanies: createdCompanies.length,
        });

        if (created > 0) {
          toast.success(`Successfully created ${created} companies`);
        }

        if (errors.length > 0) {
          toast.error(
            `${errors.length} companies failed to create. Check logs for details.`
          );
          logger.warn('Company creation errors:', errors);
        }

        // Call completion callback
        onExtractionComplete?.();
      } else {
        throw new Error(response.error || 'Failed to create companies');
      }
    } catch (error) {
      logger.error('Batch company creation failed:', error as any);
      toast.error(
        `Failed to create companies: ${error instanceof Error ? error.message : 'Unknown error'}`
      );
    } finally {
      setIsCreating(false);
    }
  }, [selectedCompanies, extractedCompanies, onExtractionComplete, toast]);

  const getConfidenceColor = (score?: number) => {
    if (!score) return 'bg-gray-500';
    if (score >= 0.8) return 'bg-success-600';
    if (score >= 0.6) return 'bg-warning-600';
    return 'bg-error-500';
  };

  const getConfidenceLabel = (score?: number) => {
    if (!score) return 'Unknown';
    if (score >= 0.8) return 'High';
    if (score >= 0.6) return 'Medium';
    return 'Low';
  };

  const renderExtractionStep = () => (
    <div className="space-y-6">
      <div className="text-center space-y-4">
        <Building2 className="w-16 h-16 mx-auto text-muted-foreground" />
        <div>
          <h3 className="text-lg font-semibold">
            Extract Companies from Contacts
          </h3>
          <p className="text-sm text-muted-foreground mt-2">
            Analyze all contact email addresses to identify and extract company
            information. Duplicate companies will be automatically filtered out.
          </p>
        </div>
      </div>

      <div className="flex justify-center">
        <Button
          data-testid="company-extraction-dialog-start"
          onClick={handleExtractCompanies}
          disabled={isExtracting}
          className="min-w-[200px]"
        >
          {isExtracting ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Extracting...
            </>
          ) : (
            <>
              <Building2 className="w-4 h-4 mr-2" />
              Start Extraction
            </>
          )}
        </Button>
      </div>

      {isExtracting && (
        <div className="text-center text-sm text-muted-foreground">
          This may take a few moments...
        </div>
      )}
    </div>
  );

  const renderReviewStep = () => (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold">Review Extracted Companies</h3>
          <p className="text-sm text-muted-foreground">
            Select companies to add to your database
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            data-testid="company-extraction-dialog-select-all"
            variant="outline"
            size="sm"
            onClick={handleSelectAll}
          >
            Select All
          </Button>
          <Button
            data-testid="company-extraction-dialog-deselect-all"
            variant="outline"
            size="sm"
            onClick={handleDeselectAll}
          >
            Deselect All
          </Button>
        </div>
      </div>

      {extractionSummary && (
        <div
          data-testid="company-extraction-dialog-summary"
          className="bg-muted/50 rounded-lg p-3 text-sm"
        >
          <div className="flex items-center gap-2 mb-2">
            <AlertCircle className="w-4 h-4" />
            <span className="font-medium">Extraction Summary</span>
          </div>
          <div className="grid grid-cols-3 gap-4 text-xs">
            <div>
              <span className="text-muted-foreground">Processed:</span>
              <span className="ml-1 font-medium">
                {extractionSummary.processed}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Found:</span>
              <span className="ml-1 font-medium">
                {extractionSummary.extracted}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground">Errors:</span>
              <span className="ml-1 font-medium">
                {extractionSummary.errors.length}
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="max-h-[400px] overflow-y-auto space-y-2">
        {extractedCompanies.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <Building2 className="w-12 h-12 mx-auto mb-2 opacity-50" />
            <p>No new companies found</p>
          </div>
        ) : (
          extractedCompanies.map((company) => (
            <div
              key={company.id}
              className={`border rounded-lg p-3 space-y-2 transition-colors ${
                selectedCompanies.has(company.id)
                  ? 'border-primary bg-primary/5'
                  : 'border-border hover:border-primary/50'
              }`}
            >
              <div className="flex items-start gap-3">
                <Checkbox
                  checked={selectedCompanies.has(company.id)}
                  onCheckedChange={() => handleToggleCompany(company.id)}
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
          ))
        )}
      </div>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          {selectedCompanies.size} of {extractedCompanies.length} companies
          selected
        </span>
      </div>
    </div>
  );

  const renderCompleteStep = () => (
    <div className="text-center space-y-4">
      <CheckCircle2 className="w-16 h-16 mx-auto text-success-600" />
      <div>
        <h3 className="text-lg font-semibold">
          Companies Created Successfully
        </h3>
        <p className="text-sm text-muted-foreground mt-2">
          The selected companies have been added to your database and linked to
          their respective contacts.
        </p>
      </div>
    </div>
  );

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        data-testid={dataTestId || 'company-extraction-dialog'}
        className="max-w-2xl max-h-[80vh] overflow-hidden flex flex-col"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Building2 className="w-5 h-5" />
            Auto-Extract Companies
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto">
          {currentStep === 'extraction' && renderExtractionStep()}
          {currentStep === 'review' && renderReviewStep()}
          {currentStep === 'complete' && renderCompleteStep()}
        </div>

        <DialogFooter>
          {currentStep === 'extraction' && (
            <Button
              data-testid="company-extraction-dialog-cancel"
              variant="outline"
              onClick={onClose}
            >
              Cancel
            </Button>
          )}

          {currentStep === 'review' && (
            <>
              <Button
                data-testid="company-extraction-dialog-cancel"
                variant="outline"
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button
                data-testid="company-extraction-dialog-create"
                onClick={handleCreateSelected}
                disabled={isCreating || selectedCompanies.size === 0}
              >
                {isCreating ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Creating...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 mr-2" />
                    Create {selectedCompanies.size} Companies
                  </>
                )}
              </Button>
            </>
          )}

          {currentStep === 'complete' && (
            <Button
              data-testid="company-extraction-dialog-done"
              onClick={onClose}
            >
              Done
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default CompanyExtractionDialog;
