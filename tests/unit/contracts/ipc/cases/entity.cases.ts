// SPDX-License-Identifier: EUPL-1.2
/**
 * kg:entity:* / entity:* (entityDirectClient over window.kg.entity,
 * entityInvokeClient, kgEntityClient) and kg:user:* (userDirectClient over
 * window.kg.user). All defaultConfig: outgoing keys are snake-cased.
 */
import {
  entityDirectClient,
  entityInvokeClient,
  kgEntityClient,
  userDirectClient,
} from '../../../../../src/renderer/src/ipc/clients';
import { viaClient, type ContractCase } from '../contract';
import { email, id, isoDate, text } from '../sentinels';

const PROFILE = 'src/renderer/src/hooks/app/useUserProfile.ts';

export function entityCases(): ContractCase[] {
  const e = (channel: string, method: string, source: string) => ({
    channel,
    site: `entityDirectClient.${method}`,
    source,
  });
  return [
    viaClient(
      e(
        'kg:entity:create',
        'create',
        'src/renderer/src/components/ContactDetail/LinkCompanyDialog.tsx:37'
      ),
      entityDirectClient.create,
      { type: 'Company', data: { name: text('company') } }
    ),
    viaClient(
      e(
        'kg:entity:delete',
        'delete',
        'src/renderer/src/hooks/domain/useCompanyDetail.ts:215'
      ),
      entityDirectClient.delete,
      { id: id() }
    ),
    viaClient(
      e(
        'kg:entity:get',
        'get',
        'src/renderer/src/components/ContactIntelligence/hooks/useContactEnhancement.ts:168'
      ),
      entityDirectClient.get,
      { id: id() }
    ),
    viaClient(
      e(
        'kg:entity:getBatch',
        'getBatch',
        'src/renderer/src/hooks/domain/useAllPaths.ts:93'
      ),
      entityDirectClient.getBatch,
      { ids: [id(), id()] }
    ),
    viaClient(
      e(
        'kg:entity:getByType',
        'getByType',
        'src/renderer/src/hooks/domain/useCompanyIntelligence.ts:74'
      ),
      entityDirectClient.getByType,
      { type: 'Company' }
    ),
    viaClient(
      e(
        'kg:entity:getCascadeImpact',
        'getCascadeImpact',
        'src/renderer/src/components/CompanyDetail/useCompanyDeleteImpact.ts:39'
      ),
      entityDirectClient.getCascadeImpact,
      { id: id() }
    ),
    viaClient(
      e(
        'kg:entity:navigation',
        'navigation',
        'src/renderer/src/hooks/domain/useEntityNavigation.ts:48'
      ),
      entityDirectClient.navigation,
      { currentId: id(), type: 'Contact' }
    ),
    viaClient(
      e(
        'kg:entity:restore',
        'restore',
        'src/renderer/src/hooks/domain/useContactDelete.ts:310'
      ),
      entityDirectClient.restore,
      { id: id(), deletedAt: isoDate() }
    ),
    viaClient(
      e(
        'kg:entity:update',
        'update',
        'src/renderer/src/components/ContactIntelligence/hooks/useBulkAdd.ts:287'
      ),
      entityDirectClient.update,
      {
        id: id(),
        // useBulkAdd builds these keys in snake_case itself.
        updates: { first_name: text('first'), job_title: text('title') },
      }
    ),
    viaClient(
      {
        channel: 'entity:updateNote',
        site: 'entityInvokeClient.updateNote',
        source:
          'src/renderer/src/components/CompanyDetail/AddNoteDialog.tsx:89',
      },
      entityInvokeClient.updateNote,
      {
        noteId: id(),
        content: text('content'),
        title: text('title'),
        format: 'markdown',
      }
    ),
    viaClient(
      {
        channel: 'kg:entity:getBatch',
        label: 'records',
        site: 'kgEntityClient.getBatch',
        source: 'src/renderer/src/components/records/recordHooks.ts:153',
      },
      kgEntityClient.getBatch,
      { ids: [id()] }
    ),
    viaClient(
      {
        channel: 'kg:user:getCurrent',
        site: 'userDirectClient.getCurrent',
        source: `${PROFILE}:44`,
      },
      userDirectClient.getCurrent
    ),
    viaClient(
      {
        channel: 'kg:user:getPreferences',
        site: 'userDirectClient.getPreferences',
        source: `${PROFILE}:45`,
      },
      userDirectClient.getPreferences
    ),
    viaClient(
      {
        channel: 'kg:user:getEmails',
        site: 'userDirectClient.getEmails',
        source: `${PROFILE}:46`,
      },
      userDirectClient.getEmails
    ),
    viaClient(
      {
        channel: 'kg:user:addEmail',
        site: 'userDirectClient.addEmail',
        source: `${PROFILE}:252`,
      },
      userDirectClient.addEmail,
      { address: email(), type: 'work', is_primary: true }
    ),
    viaClient(
      {
        channel: 'kg:user:updateEmail',
        site: 'userDirectClient.updateEmail',
        source: `${PROFILE}:279`,
      },
      userDirectClient.updateEmail,
      { email_id: id(), address: email(), type: 'personal', is_primary: false }
    ),
    viaClient(
      {
        channel: 'kg:user:removeEmail',
        site: 'userDirectClient.removeEmail',
        source: `${PROFILE}:302`,
      },
      userDirectClient.removeEmail,
      { email_id: id() }
    ),
    viaClient(
      {
        channel: 'kg:user:setPreference',
        site: 'userDirectClient.setPreference',
        source: `${PROFILE}:195`,
      },
      userDirectClient.setPreference,
      'region',
      'CH'
    ),
    viaClient(
      {
        channel: 'kg:user:update',
        site: 'userDirectClient.update',
        source: `${PROFILE}:169`,
        reproduces: 'Unrecognized keys: "full_name", "avatar_path"',
        knownMismatch:
          'useUserProfile sends data.full_name / data.avatar_path; the strict userUpdateSchema only knows name / avatar_url and rejects unknown keys (VALIDATION_ERROR) — Settings → Profile name and avatar never save',
      },
      userDirectClient.update,
      { data: { full_name: text('name'), avatar_path: text('avatar') } }
    ),
    viaClient(
      {
        channel: 'kg:user:getOnboarding',
        site: 'userDirectClient.getOnboarding',
        source: 'src/renderer/src/hooks/app/useOnboarding.ts:246',
      },
      userDirectClient.getOnboarding
    ),
    viaClient(
      {
        channel: 'kg:user:updateOnboarding',
        site: 'userDirectClient.updateOnboarding',
        source: 'src/renderer/src/hooks/app/useOnboarding.ts:184',
      },
      userDirectClient.updateOnboarding,
      2,
      false
    ),
  ];
}
