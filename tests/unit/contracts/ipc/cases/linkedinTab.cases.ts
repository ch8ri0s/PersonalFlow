// SPDX-License-Identifier: EUPL-1.2
/**
 * LinkedIn hidden-source paths the call-site scan cannot see, because the
 * channel is passed to a helper rather than to window.kg directly:
 *
 *   - ipc/operations/linkedinTabOperations.ts — a hand-rolled client
 *     (`invokeKg(CHANNEL.x, …)`, no key transform). Cases call the REAL
 *     exported functions.
 *   - hooks/app/useLinkedInDmaStatus.ts — module-private
 *     `invokeDmaMutation('linkedin:dma…', payload)`. Cases copy each call
 *     site's literal payload through window.kg.invoke.
 *
 * All of these are registered only with the AD-31 hidden-sources list off.
 */
import {
  applyLinkedInDiff,
  attachLinkedInTab,
  checkLinkedInUpdates,
  detachLinkedInTab,
  enrichLinkedInProfile,
  focusLinkedInTab,
  getLinkedInTabStatus,
  navigateLinkedInTabSearch,
  resizeLinkedInTab,
  saveLinkedInUrlToContact,
  signOutLinkedInTab,
} from '../../../../../src/renderer/src/ipc/operations/linkedinTabOperations';
import { viaClient, viaKg, type ContractCase } from '../contract';
import { id, text } from '../sentinels';

const TABS = 'src/renderer/src/components/ContactDetail/tabs';
const DMA = 'src/renderer/src/hooks/app/useLinkedInDmaStatus.ts';
const bounds = () => ({ x: 120, y: 64, width: 800, height: 600 });

export function linkedinTabCases(): ContractCase[] {
  const tab = (channel: string, fn: string, source: string) => ({
    channel: `kg:linkedin-tab:${channel}`,
    site: `linkedinTabOperations.${fn}`,
    source,
  });
  const dma = (channel: string, line: number, payload: unknown) =>
    viaKg(
      {
        channel,
        label: 'invokeDmaMutation',
        site: `kg.invoke:${channel}`,
        source: `${DMA}:${line}`,
      },
      'invoke',
      channel,
      payload
    );
  return [
    viaClient(
      tab(
        'attach',
        'attachLinkedInTab',
        `${TABS}/useLinkedInTabController.ts:179`
      ),
      attachLinkedInTab,
      {
        contactId: id(),
        bounds: bounds(),
      }
    ),
    viaClient(
      tab(
        'detach',
        'detachLinkedInTab',
        `${TABS}/useLinkedInTabController.ts:122`
      ),
      detachLinkedInTab
    ),
    viaClient(
      tab(
        'focus',
        'focusLinkedInTab',
        'src/renderer/src/components/ContactDetail/linkedin/useLinkedInProfileStop.ts:97'
      ),
      focusLinkedInTab
    ),
    viaClient(
      tab(
        'status',
        'getLinkedInTabStatus',
        `${TABS}/useLinkedInTabController.ts:266`
      ),
      getLinkedInTabStatus
    ),
    viaClient(
      tab(
        'sign-out',
        'signOutLinkedInTab',
        `${TABS}/useLinkedInTabController.ts:550`
      ),
      signOutLinkedInTab
    ),
    viaClient(
      tab(
        'resize',
        'resizeLinkedInTab',
        `${TABS}/useLinkedInTabResizeWatcher.ts:89`
      ),
      resizeLinkedInTab,
      bounds()
    ),
    viaClient(
      tab(
        'navigate-search',
        'navigateLinkedInTabSearch',
        `${TABS}/useLinkedInTabSaveAndSearch.ts:179`
      ),
      navigateLinkedInTabSearch,
      { contactId: id() }
    ),
    viaClient(
      tab(
        'check-updates',
        'checkLinkedInUpdates',
        `${TABS}/useLinkedInTabCheckUpdates.ts:86`
      ),
      checkLinkedInUpdates,
      { contactId: id() }
    ),
    viaClient(
      tab(
        'apply-diff',
        'applyLinkedInDiff',
        `${TABS}/useLinkedInTabCheckUpdates.ts:156`
      ),
      applyLinkedInDiff,
      {
        contactId: id(),
        applyCompany: text('company'),
        applyJobTitle: text('title'),
        applyHeadline: text('headline'),
        applyLocation: text('location'),
      }
    ),
    viaClient(
      tab('enrich', 'enrichLinkedInProfile', `${TABS}/useLinkedInEnrich.ts:70`),
      enrichLinkedInProfile,
      {
        contactId: id(),
      }
    ),
    viaClient(
      {
        channel: 'kg:entity:update',
        label: 'save LinkedIn URL',
        site: 'linkedinTabOperations.saveLinkedInUrlToContact',
        source: `${TABS}/useLinkedInTabSaveAndSearch.ts:141`,
      },
      saveLinkedInUrlToContact,
      { contactId: id(), url: 'https://www.linkedin.com/in/sentinel-person' }
    ),
    dma('linkedin:dmaSetAttestation', 138, { attested: true }),
    dma('linkedin:dmaStartOAuth', 148, {}),
    dma('linkedin:dmaDisconnect', 158, { delete_source_records: false }),
    dma('linkedin:dmaSetAutoSync', 168, { enabled: true }),
    dma('linkedin:dmaSetCadence', 178, { cadence_days: 30 }), // UI offers 14 | 21 | 30
  ];
}
