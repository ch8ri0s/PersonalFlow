// SPDX-License-Identifier: EUPL-1.2
/**
 * contact:*, contact:streamlined:*, kg:workflow:* and the contact entity
 * direct client. Typed clients use defaultConfig: camelCase args are
 * snake-cased on the way out.
 */
import {
  contactClient,
  contactEntityClient,
  contactStreamlinedClient,
  workflowContactClient,
} from '../../../../../src/renderer/src/ipc/clients';
import { checkForDuplicates } from '../../../../../src/renderer/src/utils/duplicateDetection';
import type { UnifiedContactFormData } from '../../../../../src/renderer/src/types/UnifiedContactModal';
import { viaClient, type ContractCase } from '../contract';
import { email, id, isoDate, text } from '../sentinels';

export function contactCases(): ContractCase[] {
  return [
    viaClient(
      {
        channel: 'contact:addNote',
        site: 'contactClient.addNote',
        source:
          'src/renderer/src/components/CompanyDetail/AddNoteDialog.tsx:119',
      },
      contactClient.addNote,
      { contactId: id(), content: text('note'), title: text('title') }
    ),
    viaClient(
      {
        channel: 'contact:deleteNote',
        site: 'contactClient.deleteNote',
        source: 'src/renderer/src/components/CompanyDetail/NotesList.tsx:143',
      },
      contactClient.deleteNote,
      { noteId: id() }
    ),
    viaClient(
      {
        channel: 'contact:getNotes',
        site: 'contactClient.getNotes',
        source: 'src/renderer/src/hooks/domain/useCompanyDetail.ts:175',
      },
      contactClient.getNotes,
      { contactId: id() }
    ),
    viaClient(
      {
        channel: 'contact:batchLastInteractions',
        site: 'contactClient.batchLastInteractions',
        source:
          'src/renderer/src/services/unifiedData/ContactRelationshipsTransformer.ts:139',
      },
      contactClient.batchLastInteractions,
      { contactIds: [id(), id()] }
    ),
    viaClient(
      {
        channel: 'contact:bulkDelete',
        site: 'contactClient.bulkDelete',
        source: 'src/renderer/src/hooks/domain/useContactBulkOperations.ts:132',
      },
      contactClient.bulkDelete,
      { contactIds: [id(), id()] }
    ),
    viaClient(
      {
        channel: 'contact:bulkExport',
        site: 'contactClient.bulkExport',
        source: 'src/renderer/src/hooks/domain/useContactBulkOperations.ts:319',
      },
      contactClient.bulkExport,
      { contactIds: [id()], format: 'csv' }
    ),
    viaClient(
      {
        channel: 'contact:bulkRestore',
        site: 'contactClient.bulkRestore',
        source: 'src/renderer/src/hooks/domain/useContactBulkOperations.ts:218',
      },
      contactClient.bulkRestore,
      { snapshots: [{ id: id(), deletedAt: isoDate() }] }
    ),
    viaClient(
      {
        channel: 'contact:bulkUpdateTags',
        site: 'contactClient.bulkUpdateTags',
        source: 'src/renderer/src/hooks/domain/useContactBulkOperations.ts:270',
      },
      contactClient.bulkUpdateTags,
      { contactIds: [id()], tags: [text('tag')], operation: 'add' }
    ),
    viaClient(
      {
        channel: 'contact:changeCompany',
        site: 'contactClient.changeCompany',
        source:
          'src/renderer/src/components/ContactDetail/LinkCompanyDialog.tsx:55',
      },
      contactClient.changeCompany,
      { contactId: id(), companyId: id() }
    ),
    // Drives the real call site (Bulk Add / contact form pre-save check), so
    // the payload is what checkForDuplicates builds from the form, not a
    // hand copy of it.
    ((form) => ({
      channel: 'contact:checkDuplicates',
      site: 'contactClient.checkDuplicates',
      source: 'src/renderer/src/utils/duplicateDetection.ts:73',
      args: [form],
      call: () => checkForDuplicates(form as UnifiedContactFormData),
    }))({
      firstName: text('first'),
      lastName: text('last'),
      emails: [{ value: email() }],
      phones: [{ value: '+41791234567' }],
      company: text('company'),
      jobTitle: text('title'),
    }),
    viaClient(
      {
        channel: 'contact:getAvailableTags',
        site: 'contactClient.getAvailableTags',
        source: 'src/renderer/src/hooks/domain/useContactTags.ts:110',
      },
      contactClient.getAvailableTags,
      { limit: 100 }
    ),
    viaClient(
      {
        channel: 'contact:updateTags',
        site: 'contactClient.updateTags',
        source: 'src/renderer/src/hooks/domain/useContactTags.ts:165',
      },
      contactClient.updateTags,
      { contactId: id(), tags: [text('tag')], operation: 'add' }
    ),
    viaClient(
      {
        channel: 'contact:getDetail',
        site: 'contactClient.getDetail',
        source:
          'src/renderer/src/components/ContactIntelligence/hooks/useGapReviewActions.ts:114',
      },
      contactClient.getDetail,
      { id: id(), includeEmployment: true }
    ),
    viaClient(
      {
        channel: 'contact:updateEmployment',
        site: 'contactClient.updateEmployment',
        source:
          'src/renderer/src/components/Employment/useEmploymentEditForm.ts:148',
      },
      contactClient.updateEmployment,
      {
        contactId: id(),
        relationId: id(),
        jobTitle: text('title'),
        startDate: '2024-01-01',
        endDate: '2025-06-30',
        isCurrent: false,
      }
    ),
    viaClient(
      {
        channel: 'kg:entity:markVerified',
        site: 'contactEntityClient.markVerified',
        source:
          'src/renderer/src/components/ContactDetail/tabs/ContactInfoTab.tsx:76',
      },
      contactEntityClient.markVerified,
      { id: id() }
    ),
    viaClient(
      {
        channel: 'contact:streamlined:create',
        site: 'contactStreamlinedClient.create',
        source:
          'src/renderer/src/services/unifiedData/WorkflowOperationRouter.ts:77',
      },
      contactStreamlinedClient.create,
      {
        streamlinedData: {
          firstName: text('first'),
          lastName: text('last'),
          jobTitle: text('title'),
          company: text('company'),
          notes: text('notes'),
        },
        workflowOptions: {},
      } as never
    ),
    viaClient(
      {
        channel: 'kg:workflow:createContact',
        site: 'workflowContactClient.createContact',
        source:
          'src/renderer/src/components/ContactIntelligence/utils/bulkAddHelpers.ts:49',
      },
      workflowContactClient.createContact,
      {
        contact_data: {
          first_name: text('first'),
          last_name: text('last'),
          email: email(),
          company: text('company'),
          job_title: text('title'),
          phone: '+41791234567',
          notes: text('notes'),
        },
      } as never
    ),
    viaClient(
      {
        channel: 'kg:workflow:mergeEntities',
        site: 'workflowContactClient.mergeEntities',
        source: 'src/renderer/src/components/Company/SmartMergeDialog.tsx:99',
      },
      workflowContactClient.mergeEntities,
      { primaryEntityId: id(), duplicateEntityIds: [id()] }
    ),
    viaClient(
      {
        channel: 'kg:workflow:runEmailTagExtraction',
        site: 'workflowContactClient.runEmailTagExtraction',
        source: 'src/renderer/src/components/suggestions/useTagScan.ts:23',
      },
      workflowContactClient.runEmailTagExtraction
    ),
    viaClient(
      {
        channel: 'kg:workflow:updateContact',
        site: 'workflowContactClient.updateContact',
        source: 'src/renderer/src/hooks/domain/useContactDetail.ts:239',
      },
      workflowContactClient.updateContact,
      {
        contactId: id(),
        contactData: { firstName: text('first'), jobTitle: text('title') },
      } as never
    ),
  ];
}
