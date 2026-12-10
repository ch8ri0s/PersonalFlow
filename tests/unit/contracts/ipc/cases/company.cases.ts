// SPDX-License-Identifier: EUPL-1.2
/** company:*, tag:* and the company entity direct client (window.kg.entity). */
import {
  companyClient,
  companyEntityClient,
  tagClient,
} from '../../../../../src/renderer/src/ipc/clients';
import { viaClient, type ContractCase } from '../contract';
import { id, text, url } from '../sentinels';

export function companyCases(): ContractCase[] {
  return [
    viaClient(
      {
        channel: 'company:autoTagContacts',
        site: 'companyClient.autoTagContacts',
        source: 'src/renderer/src/services/domain/CompanyService.ts:344',
        reproduces: '<root>: Invalid input: expected object, received string',
        knownMismatch:
          'client passes a bare company id string; the schema requires an object with company_id AND tag_name, which the renderer API has no parameter for — unreachable (CompanyService.autoTagContacts has no caller): dead, propose delete',
      },
      companyClient.autoTagContacts,
      id()
    ),
    viaClient(
      {
        channel: 'company:bulkEnrichment',
        site: 'companyClient.bulkEnrichment',
        source:
          'src/renderer/src/components/Company/hooks/useBulkEnrichment.ts:114',
      },
      companyClient.bulkEnrichment,
      { selectedCompanyIds: [id(), id()] }
    ),
    viaClient(
      {
        channel: 'company:deleteOrphans',
        site: 'companyClient.deleteOrphans',
        source: 'src/renderer/src/pages/companies/useCompaniesLogic.ts:107',
      },
      companyClient.deleteOrphans,
      { dryRun: true }
    ),
    viaClient(
      {
        channel: 'company:getContacts',
        site: 'companyClient.getContacts',
        source: 'src/renderer/src/components/ContactsModal.tsx:74',
      },
      companyClient.getContacts,
      { companyId: id() }
    ),
    viaClient(
      {
        channel: 'company:search',
        site: 'companyClient.search',
        source: 'src/renderer/src/services/domain/CompanyService.ts:216',
      },
      companyClient.search,
      { query: text('query'), limit: 10 }
    ),
    viaClient(
      {
        channel: 'kg:entity:create',
        label: 'company create',
        site: 'companyEntityClient.create',
        source: 'src/renderer/src/services/domain/CompanyService.ts:159',
      },
      companyEntityClient.create,
      {
        type: 'Company',
        data: {
          name: text('company'),
          industry: text('industry'),
          website: url(),
          linkedinUrl: url(),
        },
      }
    ),
    viaClient(
      {
        channel: 'kg:entity:update',
        label: 'company update',
        site: 'companyEntityClient.update',
        source: 'src/renderer/src/services/domain/CompanyService.ts:176',
      },
      companyEntityClient.update,
      {
        id: id(),
        updates: { name: text('company'), industry: text('industry') },
      }
    ),
    viaClient(
      {
        channel: 'kg:entity:delete',
        label: 'company delete',
        site: 'companyEntityClient.delete',
        source: 'src/renderer/src/services/domain/CompanyService.ts:194',
      },
      companyEntityClient.delete,
      { id: id() }
    ),
    viaClient(
      {
        channel: 'kg:entity:get',
        label: 'company get',
        site: 'companyEntityClient.get',
        source: 'src/renderer/src/services/domain/CompanyService.ts:74',
      },
      companyEntityClient.get,
      { id: id() }
    ),
    viaClient(
      {
        channel: 'kg:entity:getByType',
        label: 'company list',
        site: 'companyEntityClient.getByType',
        source: 'src/renderer/src/services/domain/CompanyService.ts:90',
      },
      companyEntityClient.getByType,
      { type: 'Company', limit: 50, offset: 0 }
    ),
    viaClient(
      {
        channel: 'tag:search',
        site: 'tagClient.search',
        source: 'src/renderer/src/services/domain/TagService.ts:30',
      },
      tagClient.search,
      { query: text('tag'), limit: 20 }
    ),
  ];
}
