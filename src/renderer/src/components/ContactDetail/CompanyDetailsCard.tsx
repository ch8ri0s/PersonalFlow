// SPDX-License-Identifier: EUPL-1.2
/**
 * CompanyDetailsCard Component
 * Extracted from CompanyTab.tsx for ESLint max-lines compliance
 *
 * Renders the linked company's details plus its header actions
 * (change company / view this contact's network in the graph).
 */

import React from 'react';
import { Link } from 'react-router-dom';
import { Building2, Briefcase, ArrowLeftRight, Network } from 'lucide-react';
import { Card, CardContent, CardHeader, Badge, Button } from '../../ui';
import type { EmploymentData } from '../Employment';
import type { Company } from '../../types/entities';
import type { Contact } from '../../types/contacts';

interface CompanyDetailsCardProps {
  contact: Contact;
  company: Company;
  employment: (EmploymentData & { company?: Company }) | null;
  onChangeCompany: () => void;
  onViewInGraph: () => void;
  t: (key: string, options?: Record<string, unknown>) => string;
}

export const CompanyDetailsCard: React.FC<CompanyDetailsCardProps> = ({
  contact,
  company,
  employment,
  onChangeCompany,
  onViewInGraph,
  t,
}) => (
  <Card data-testid="contact-company-card">
    <CardHeader>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">
          {t('contacts.companyDetails')}
        </h2>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={onViewInGraph}
            data-testid="view-in-graph-button"
          >
            <Network className="h-4 w-4 mr-1" aria-hidden="true" />
            {t('contacts.viewInGraph')}
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={onChangeCompany}
            data-testid="change-company-button"
          >
            <ArrowLeftRight className="h-4 w-4 mr-1" aria-hidden="true" />
            {t('contacts.changeCompany')}
          </Button>
        </div>
      </div>
    </CardHeader>
    <CardContent className="space-y-4">
      <div
        className="flex items-start space-x-3"
        data-testid="contact-company-name"
      >
        <Building2
          className="h-5 w-5 text-muted-foreground mt-0.5"
          aria-hidden="true"
        />
        <div>
          <p className="text-sm font-medium text-muted-foreground">
            {t('contacts.companyName')}
          </p>
          <Link
            to={`/companies/${company.id}`}
            className="text-lg font-semibold text-primary hover:underline"
            data-testid="contact-company-link"
          >
            {company.name}
          </Link>
        </div>
      </div>

      {(employment?.position || contact.jobTitle) && (
        <div
          className="flex items-start space-x-3"
          data-testid="contact-company-position"
        >
          <Briefcase
            className="h-5 w-5 text-muted-foreground mt-0.5"
            aria-hidden="true"
          />
          <div>
            <p className="text-sm font-medium text-muted-foreground">
              {t('contacts.position')}
            </p>
            <p className="text-sm">
              {employment?.position || contact.jobTitle}
            </p>
          </div>
        </div>
      )}

      {company.industry && (
        <div data-testid="contact-company-industry">
          <p className="text-sm font-medium text-muted-foreground mb-2">
            {t('companies.industry')}
          </p>
          <Badge variant="secondary">{company.industry}</Badge>
        </div>
      )}

      {company.description && (
        <div data-testid="contact-company-description">
          <p className="text-sm font-medium text-muted-foreground mb-2">
            {t('contacts.about')}
          </p>
          <p className="text-sm text-muted-foreground">{company.description}</p>
        </div>
      )}
    </CardContent>
  </Card>
);

export default CompanyDetailsCard;
