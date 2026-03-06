// SPDX-License-Identifier: EUPL-1.2
/**
 * CompanyInfoTab Component
 *
 * Displays company information with inline editing using shared components.
 * Sections: Overview, Key People, Business Details, Financial, Locations, Tags, Metadata
 */

import React, { useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import {
  FileText,
  Globe,
  MapPin,
  Users,
  Briefcase,
  Calendar,
  DollarSign,
  GitBranch,
  UserCheck,
  ExternalLink,
} from 'lucide-react';
import { Badge } from '../../../ui';
import { EntityInfoField } from '../../shared/EntityInfoField';
import { EntityInfoSection } from '../../shared/EntityInfoSection';
import { EntityMetadataCard } from '../../shared/EntityMetadataCard';
import { TagsDisplay } from '../../ContactDetail/components/TagsDisplay';
import { useCompanyInlineEdit } from '../../../hooks/domain/useCompanyInlineEdit';
import type { Company } from '../../../types/domain/company';

interface CompanyInfoTabProps {
  /** Company data */
  company: Company;
  /** State setter for inline editing */
  setCompany: React.Dispatch<React.SetStateAction<Company | null>>;
}

/** Website link renderer */
const WebsiteLink: React.FC<{ value: string; companyName: string }> = ({
  value,
  companyName,
}) => (
  <a
    href={value.startsWith('http') ? value : `https://${value}`}
    target="_blank"
    rel="noopener noreferrer"
    className="text-sm text-primary hover:underline flex items-center gap-1"
    aria-label={`Visit ${companyName} website`}
  >
    {value}
    <ExternalLink className="h-3 w-3" aria-hidden="true" />
  </a>
);

/** Business details grid section */
const BusinessDetailsGrid: React.FC<{
  company: Company;
  handleFieldSave: (fieldName: string) => (value: string) => Promise<void>;
}> = ({ company, handleFieldSave }) => {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-2 gap-4">
      <EntityInfoField
        icon={Globe}
        label={t('companies.website')}
        value={company.website || ''}
        onSave={handleFieldSave('website')}
        placeholder={t('companies.addWebsite', 'Add website...')}
        allowEmpty={true}
        renderValue={(val) => (
          <WebsiteLink value={val} companyName={company.name} />
        )}
        data-testid="company-website"
      />
      <EntityInfoField
        icon={Briefcase}
        label={t('companies.industry')}
        value={company.industry || ''}
        onSave={handleFieldSave('industry')}
        placeholder={t('companies.addIndustry', 'Add industry...')}
        allowEmpty={true}
        data-testid="company-industry"
      />
      <EntityInfoField
        icon={Calendar}
        label={t('companies.founded')}
        value={company.founded || ''}
        onSave={handleFieldSave('founded')}
        placeholder={t('companies.addFounded', 'Add founding year...')}
        allowEmpty={true}
        data-testid="company-founded"
      />
      <EntityInfoField
        icon={Users}
        label={t('companies.size')}
        value={company.size || ''}
        onSave={handleFieldSave('size')}
        placeholder={t('companies.addSize', 'Add company size...')}
        allowEmpty={true}
        data-testid="company-size"
      />
    </div>
  );
};

/** Specialties badge list */
const SpecialtiesList: React.FC<{
  specialties: string[];
}> = ({ specialties }) => {
  const { t } = useTranslation();
  return (
    <div data-testid="company-specialties">
      <p className="text-sm font-medium text-muted-foreground mb-2">
        {t('companies.specialties')}
      </p>
      <div
        className="flex flex-wrap gap-2"
        data-testid="company-specialties-list"
      >
        {specialties.map((specialty: string) => (
          <Badge
            key={specialty}
            variant="secondary"
            data-testid={`company-specialty-${specialty}`}
          >
            {specialty}
          </Badge>
        ))}
      </div>
    </div>
  );
};

export const CompanyInfoTab: React.FC<CompanyInfoTabProps> = ({
  company,
  setCompany,
}) => {
  const { t } = useTranslation();
  const [tags, setTags] = useState<string[]>(company.tags || []);

  const { updateField } = useCompanyInlineEdit({
    company,
    setCompany,
  });

  const handleFieldSave = (fieldName: string) => async (value: string) => {
    await updateField(fieldName, value);
  };

  const handleTagsChange = useCallback((newTags: string[]) => {
    setTags(newTags);
  }, []);

  return (
    <div className="space-y-6" data-testid="company-information-tab">
      {/* Overview */}
      <EntityInfoSection
        title={t('companies.overview')}
        data-testid="company-overview-card"
      >
        <EntityInfoField
          icon={FileText}
          label={t('companies.description')}
          value={company.description || ''}
          onSave={handleFieldSave('description')}
          placeholder={t('companies.addDescription', 'Add a description...')}
          type="textarea"
          allowEmpty={true}
          data-testid="company-description"
        />
      </EntityInfoSection>

      {/* Key People */}
      <EntityInfoSection
        title={t('companies.keyPeople')}
        data-testid="company-key-people-card"
      >
        <EntityInfoField
          icon={UserCheck}
          label={t('companies.ceo')}
          value={company.ceo || ''}
          onSave={handleFieldSave('ceo')}
          placeholder={t('companies.addCeo', 'Add CEO name...')}
          allowEmpty={true}
          data-testid="company-ceo"
        />
      </EntityInfoSection>

      {/* Business Details */}
      <EntityInfoSection
        title={t('companies.businessDetails')}
        data-testid="company-business-details-card"
      >
        <BusinessDetailsGrid
          company={company}
          handleFieldSave={handleFieldSave}
        />
        {company.specialties && company.specialties.length > 0 && (
          <SpecialtiesList specialties={company.specialties} />
        )}
      </EntityInfoSection>

      {/* Financial Information */}
      <EntityInfoSection
        title={t('companies.financialInfo')}
        data-testid="company-financial-card"
      >
        <EntityInfoField
          icon={DollarSign}
          label={t('companies.revenue')}
          value={company.revenue || ''}
          onSave={handleFieldSave('revenue')}
          placeholder={t('companies.addRevenue', 'Add revenue...')}
          allowEmpty={true}
          data-testid="company-revenue"
        />
      </EntityInfoSection>

      {/* Locations */}
      <EntityInfoSection
        title={t('companies.locations')}
        data-testid="company-locations-card"
      >
        <EntityInfoField
          icon={MapPin}
          label={t('companies.location')}
          value={company.location || ''}
          onSave={handleFieldSave('location')}
          placeholder={t('companies.addLocation', 'Add location...')}
          allowEmpty={true}
          data-testid="company-location"
        />
        <EntityInfoField
          icon={GitBranch}
          label={t('companies.branches')}
          value={company.branches || ''}
          onSave={handleFieldSave('branches')}
          placeholder={t(
            'companies.addBranches',
            'e.g. New York, London, Tokyo'
          )}
          allowEmpty={true}
          data-testid="company-branches"
        />
      </EntityInfoSection>

      {/* Tags - editable with add/remove capability */}
      <EntityInfoSection
        title={t('contacts.tags')}
        data-testid="company-tags-card"
      >
        <TagsDisplay
          contactId={company.id}
          tags={tags}
          editable={true}
          onTagsChange={handleTagsChange}
          t={t}
        />
      </EntityInfoSection>

      {/* Metadata */}
      <EntityMetadataCard
        createdAt={company.createdAt}
        updatedAt={company.updatedAt}
        source={company.source}
        data-testid="company-metadata-card"
      />
    </div>
  );
};
