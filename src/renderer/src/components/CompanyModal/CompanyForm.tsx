// SPDX-License-Identifier: EUPL-1.2
/**
 * CompanyForm Component
 * Story 1.5: Create Company Entity
 * Task 1.2: Create company form fields
 */

import React from 'react';
import {
  Input,
  Textarea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  FormItem,
  FormLabel,
  FormMessage,
  FormDescription,
} from '../../ui';
import { INDUSTRY_OPTIONS, type CompanyFormData } from './companyFormSchema';

interface CompanyFormProps {
  values: CompanyFormData;
  errors: Partial<Record<keyof CompanyFormData, string>>;
  onChange: (field: keyof CompanyFormData, value: string) => void;
  onBlur?: (field: keyof CompanyFormData) => void;
  disabled?: boolean;
  translations: {
    companyName: string;
    companyNameRequired: string;
    domain: string;
    domainPlaceholder: string;
    industry: string;
    selectIndustry: string;
    location: string;
    locationPlaceholder: string;
    description: string;
    notes: string;
  };
}

export const CompanyForm: React.FC<CompanyFormProps> = ({
  values,
  errors,
  onChange,
  onBlur,
  disabled = false,
  translations,
}) => {
  return (
    <div className="space-y-4">
      {/* Company Name (Required) */}
      <FormItem>
        <FormLabel htmlFor="company-name">
          {translations.companyName} <span className="text-destructive">*</span>
        </FormLabel>
        <Input
          id="company-name"
          value={values.name}
          onChange={(e) => onChange('name', e.target.value)}
          onBlur={() => onBlur?.('name')}
          placeholder="Acme Corporation"
          disabled={disabled}
          className="bg-[var(--input-background)]"
          aria-required="true"
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? 'company-name-error' : undefined}
          data-testid="company-name-input"
        />
        {errors.name && (
          <FormMessage id="company-name-error">{errors.name}</FormMessage>
        )}
      </FormItem>

      {/* Website Domain */}
      <FormItem>
        <FormLabel htmlFor="company-domain">{translations.domain}</FormLabel>
        <Input
          id="company-domain"
          type="url"
          value={values.domain || ''}
          onChange={(e) => onChange('domain', e.target.value)}
          onBlur={() => onBlur?.('domain')}
          placeholder={translations.domainPlaceholder}
          disabled={disabled}
          className="bg-[var(--input-background)]"
          aria-invalid={!!errors.domain}
          aria-describedby={errors.domain ? 'company-domain-error' : undefined}
          data-testid="company-domain-input"
        />
        {errors.domain && (
          <FormMessage id="company-domain-error">{errors.domain}</FormMessage>
        )}
        <FormDescription>Full URL (e.g., https://example.com)</FormDescription>
      </FormItem>

      {/* Industry */}
      <FormItem>
        <FormLabel htmlFor="company-industry">
          {translations.industry}
        </FormLabel>
        <Select
          value={values.industry || ''}
          onValueChange={(value) => onChange('industry', value)}
          disabled={disabled}
        >
          <SelectTrigger
            id="company-industry"
            data-testid="company-industry-select"
            aria-label={translations.industry}
          >
            <SelectValue placeholder={translations.selectIndustry} />
          </SelectTrigger>
          <SelectContent>
            {INDUSTRY_OPTIONS.map((industry) => (
              <SelectItem key={industry} value={industry}>
                {industry}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormItem>

      {/* Location */}
      <FormItem>
        <FormLabel htmlFor="company-location">
          {translations.location}
        </FormLabel>
        <Input
          id="company-location"
          value={values.location || ''}
          onChange={(e) => onChange('location', e.target.value)}
          onBlur={() => onBlur?.('location')}
          placeholder={translations.locationPlaceholder}
          disabled={disabled}
          className="bg-[var(--input-background)]"
          data-testid="company-location-input"
        />
      </FormItem>

      {/* Description */}
      <FormItem>
        <FormLabel htmlFor="company-description">
          {translations.description}
        </FormLabel>
        <Textarea
          id="company-description"
          value={values.description || ''}
          onChange={(e) => onChange('description', e.target.value)}
          onBlur={() => onBlur?.('description')}
          placeholder="Brief description of the company..."
          disabled={disabled}
          rows={3}
          maxLength={1000}
          data-testid="company-description-input"
        />
        <FormDescription>
          {values.description?.length || 0}/1000 characters
        </FormDescription>
      </FormItem>

      {/* Notes */}
      <FormItem>
        <FormLabel htmlFor="company-notes">{translations.notes}</FormLabel>
        <Textarea
          id="company-notes"
          value={values.notes || ''}
          onChange={(e) => onChange('notes', e.target.value)}
          onBlur={() => onBlur?.('notes')}
          placeholder="Personal notes about this company..."
          disabled={disabled}
          rows={3}
          maxLength={5000}
          data-testid="company-notes-input"
        />
      </FormItem>
    </div>
  );
};

export default CompanyForm;
