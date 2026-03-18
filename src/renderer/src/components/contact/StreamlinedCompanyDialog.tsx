// SPDX-License-Identifier: EUPL-1.2
import React, { useState, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  Button,
  Input,
  Card,
  Badge,
} from '../ui';
import type { CompanyExtractionData } from '../../hooks/domain/useStreamlinedWorkflow';

export interface StreamlinedCompanyDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyExtractionData: CompanyExtractionData;
  onConfirm: (decision: {
    action: 'create' | 'select' | 'skip';
    companyId?: string;
    companyName?: string;
  }) => void;
  isExecuting?: boolean;
}

export const StreamlinedCompanyDialog: React.FC<
  StreamlinedCompanyDialogProps
> = ({
  open,
  onOpenChange,
  companyExtractionData,
  onConfirm,
  isExecuting = false,
}) => {
  const [selectedAction, setSelectedAction] = useState<
    'create' | 'select' | 'skip'
  >('create');
  const [companyName, setCompanyName] = useState(
    companyExtractionData.extractedCompanies[0]?.name || ''
  );
  const [selectedCompanyId] = useState<string>('');

  const handleConfirm = useCallback(() => {
    let decision: {
      action: 'create' | 'select' | 'skip';
      companyId?: string;
      companyName?: string;
    };

    if (selectedAction === 'create') {
      decision = { action: 'create', companyName };
    } else if (selectedAction === 'select') {
      decision = { action: 'select', companyId: selectedCompanyId };
    } else {
      decision = { action: 'skip' };
    }

    onConfirm(decision);
  }, [selectedAction, companyName, selectedCompanyId, onConfirm]);

  const extractedCompany = companyExtractionData.extractedCompanies[0];
  const confidenceColor =
    extractedCompany?.confidence > 0.8
      ? 'green'
      : extractedCompany?.confidence > 0.6
        ? 'yellow'
        : 'red';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Company Detected</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Extracted Company Information */}
          <Card className="p-4 bg-info-50 dark:bg-info-700/20 border-info-200 dark:border-info-700">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-medium text-info-700 dark:text-info-100">
                  {extractedCompany?.name}
                </h4>
                <Badge
                  variant="secondary"
                  className={`bg-${confidenceColor}-100 text-${confidenceColor}-800 dark:bg-${confidenceColor}-900 dark:text-${confidenceColor}-200`}
                >
                  {Math.round((extractedCompany?.confidence || 0) * 100)}%
                  confidence
                </Badge>
              </div>
              {extractedCompany?.domain && (
                <p className="text-sm text-info-700 dark:text-info-400">
                  Domain: {extractedCompany.domain}
                </p>
              )}
              <p className="text-xs text-info-600 dark:text-info-400">
                Source:{' '}
                {extractedCompany?.source === 'domain'
                  ? 'Email domain'
                  : 'Email signature'}
              </p>
            </div>
          </Card>

          {/* Action Selection */}
          <div className="space-y-3">
            <h5 className="font-medium text-gray-900 dark:text-gray-100">
              What would you like to do?
            </h5>

            {/* Create New Company Option */}
            <div
              className={`p-3 border rounded-lg cursor-pointer transition-colors ${
                selectedAction === 'create'
                  ? 'border-info-600 bg-info-50 dark:bg-info-700/20'
                  : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
              }`}
              onClick={() => setSelectedAction('create')}
            >
              <div className="flex items-center space-x-2">
                <input
                  type="radio"
                  id="action-create"
                  name="company-action"
                  checked={selectedAction === 'create'}
                  onChange={() => setSelectedAction('create')}
                  className="text-info-600"
                />
                <label
                  htmlFor="action-create"
                  className="font-medium cursor-pointer"
                >
                  Create new company
                </label>
              </div>
              {selectedAction === 'create' && (
                <div className="mt-2">
                  <Input
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Company name"
                    className="text-sm"
                  />
                </div>
              )}
            </div>

            {/* Select Existing Company Option */}
            <div
              className={`p-3 border rounded-lg cursor-pointer transition-colors ${
                selectedAction === 'select'
                  ? 'border-info-600 bg-info-50 dark:bg-info-700/20'
                  : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
              }`}
              onClick={() => setSelectedAction('select')}
            >
              <div className="flex items-center space-x-2">
                <input
                  type="radio"
                  id="action-select"
                  name="company-action"
                  checked={selectedAction === 'select'}
                  onChange={() => setSelectedAction('select')}
                  className="text-info-600"
                />
                <label
                  htmlFor="action-select"
                  className="font-medium cursor-pointer"
                >
                  Select existing company
                </label>
              </div>
              {selectedAction === 'select' && (
                <div className="mt-2">
                  <p className="text-sm text-gray-600 dark:text-gray-400">
                    You can search and select an existing company from your
                    database.
                  </p>
                  {/* TODO: Add company search/select component */}
                </div>
              )}
            </div>

            {/* Skip Company Option */}
            <div
              className={`p-3 border rounded-lg cursor-pointer transition-colors ${
                selectedAction === 'skip'
                  ? 'border-info-600 bg-info-50 dark:bg-info-700/20'
                  : 'border-gray-200 dark:border-gray-700 hover:border-gray-300 dark:hover:border-gray-600'
              }`}
              onClick={() => setSelectedAction('skip')}
            >
              <div className="flex items-center space-x-2">
                <input
                  type="radio"
                  id="action-skip"
                  name="company-action"
                  checked={selectedAction === 'skip'}
                  onChange={() => setSelectedAction('skip')}
                  className="text-info-600"
                />
                <label
                  htmlFor="action-skip"
                  className="font-medium cursor-pointer"
                >
                  Skip company creation
                </label>
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-400 mt-1">
                Create contact without company association
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex gap-2 justify-end pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={isExecuting}
            >
              Cancel
            </Button>
            <Button
              onClick={handleConfirm}
              disabled={
                isExecuting ||
                (selectedAction === 'create' && !companyName.trim()) ||
                (selectedAction === 'select' && !selectedCompanyId)
              }
            >
              {isExecuting ? (
                <>
                  <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full mr-2" />
                  Processing...
                </>
              ) : (
                'Continue'
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default StreamlinedCompanyDialog;
