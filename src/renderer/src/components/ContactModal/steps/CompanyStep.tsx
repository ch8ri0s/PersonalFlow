import React, { useState, useCallback } from 'react';
import { motion } from 'framer-motion';
import { Building, Briefcase, ChevronDown, ChevronUp } from 'lucide-react';
import {
  Button,
  Label,
  Card,
  CardHeader,
  CardContent,
  Input,
  Checkbox,
} from '../../ui';
import { CompanyAutocomplete } from '../../CompanyAutocomplete';
import { CompanyModal, type CreatedCompany } from '../../CompanyModal';
import { logger } from '../../../utils/logger';
import { useTranslation } from 'react-i18next';

export interface CompanyStepProps {
  contactData: any;
  workflowData?: any;
  onNext: (data?: any) => void;
  onBack?: () => void;
  hideButtons?: boolean;
  onChange?: (data: any) => void;
}

export const CompanyStep: React.FC<CompanyStepProps> = ({
  contactData,
  workflowData: _workflowData,
  onNext,
  onBack,
  hideButtons = false,
  onChange,
}) => {
  const { t } = useTranslation();
  // Initialize with existing company name to preserve value from Information step
  const [companyName, setCompanyName] = useState(contactData.companyName || '');
  const [showEmploymentDetails, setShowEmploymentDetails] = useState(false);
  const [jobTitle, setJobTitle] = useState(contactData.jobTitle || '');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [isCurrent, setIsCurrent] = useState(true);

  // Company creation modal state
  const [isCompanyModalOpen, setIsCompanyModalOpen] = useState(false);
  const [initialCompanyName, setInitialCompanyName] = useState('');

  // Extract emails for autocomplete suggestions
  const emails = contactData.emails?.map((email: any) => email.value) || [];

  // Handle opening company modal for creating new company
  const handleCreateNewCompany = useCallback((name: string) => {
    setInitialCompanyName(name);
    setIsCompanyModalOpen(true);
    logger.debug('CompanyStep: Opening company creation modal', { name });
  }, []);

  // Handle company created successfully
  const handleCompanyCreated = useCallback(
    (company: CreatedCompany) => {
      setCompanyName(company.name);
      onChange?.({ companyName: company.name });
      logger.debug('CompanyStep: Company created, auto-selected', {
        companyId: company.id,
        name: company.name,
      });
    },
    [onChange]
  );

  const handleNext = () => {
    const employmentDetails = showEmploymentDetails
      ? {
          jobTitle,
          startDate,
          endDate: isCurrent ? null : endDate,
          isCurrent,
        }
      : null;

    logger.debug('CompanyStep: Proceeding with company', {
      companyName,
      employmentDetails,
    });

    onNext({
      company: { name: companyName },
      companyName: companyName,
      employment: employmentDetails,
    });
  };

  const handleSkip = () => {
    logger.debug('CompanyStep: Skipping company step');
    onNext({ skipCompany: true });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -20 }}
      className="space-y-6"
    >
      {/* Company Selection */}
      <Card>
        <CardHeader>
          <div className="flex items-center space-x-2">
            <Building className="w-5 h-5 text-blue-500" />
            <h3 className="text-lg font-semibold">{t('contacts.company')}</h3>
          </div>
        </CardHeader>
        <CardContent>
          <div>
            <Label htmlFor="companyName">{t('contacts.companyName')}</Label>
            <CompanyAutocomplete
              value={companyName}
              onChange={(value) => {
                setCompanyName(value);
                onChange?.({ companyName: value });
              }}
              emails={emails}
              placeholder={t('contacts.searchOrEnterCompany')}
              className="mt-1"
              onCreateNew={handleCreateNewCompany}
            />
            <p className="text-xs text-muted-foreground mt-1">
              {t('companies.companiesAutomaticallyExtracted')}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Optional Employment Details */}
      <Card>
        <CardHeader>
          <button
            type="button"
            onClick={() => setShowEmploymentDetails(!showEmploymentDetails)}
            className="flex items-center justify-between w-full text-left"
          >
            <div className="flex items-center space-x-2">
              <Briefcase className="w-5 h-5 text-purple-500" />
              <h3 className="text-lg font-semibold">
                {t('contacts.employmentHistory')} ({t('forms.required')})
              </h3>
            </div>
            {showEmploymentDetails ? (
              <ChevronUp className="w-5 h-5 text-gray-500" />
            ) : (
              <ChevronDown className="w-5 h-5 text-gray-500" />
            )}
          </button>
        </CardHeader>

        {showEmploymentDetails && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
          >
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="jobTitle">{t('contacts.jobTitle')}</Label>
                <Input
                  id="jobTitle"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder={t('contacts.enterJobTitlePlaceholder')}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="startDate">Start Date</Label>
                  <Input
                    id="startDate"
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="endDate">End Date</Label>
                  <Input
                    id="endDate"
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    disabled={isCurrent}
                  />
                </div>
              </div>

              <div className="flex items-center space-x-2">
                <Checkbox
                  id="isCurrent"
                  checked={isCurrent}
                  onCheckedChange={(checked) => {
                    setIsCurrent(checked as boolean);
                    if (checked) {
                      setEndDate('');
                    }
                  }}
                />
                <Label htmlFor="isCurrent" className="text-sm font-normal">
                  Currently working here
                </Label>
              </div>
            </CardContent>
          </motion.div>
        )}
      </Card>

      {/* Action Buttons */}
      {!hideButtons && (
        <div className="flex justify-between pt-4">
          <div>
            {onBack && (
              <Button variant="outline" onClick={onBack}>
                {t('common.back')}
              </Button>
            )}
          </div>

          <div className="flex space-x-2">
            <Button variant="outline" onClick={handleSkip}>
              {t('common.next')}
            </Button>
            <Button onClick={handleNext} className="min-w-[200px]">
              {t('contacts.createContact')}
            </Button>
          </div>
        </div>
      )}

      {/* Company Creation Modal */}
      <CompanyModal
        open={isCompanyModalOpen}
        onOpenChange={setIsCompanyModalOpen}
        onSuccess={handleCompanyCreated}
        initialData={{ name: initialCompanyName }}
      />
    </motion.div>
  );
};
