// SPDX-License-Identifier: EUPL-1.2
/**
 * Exceptions to the IPC contract coverage guard. Every entry needs a reason;
 * an entry whose target no longer exists fails the guard (stale), so the
 * list can only shrink honestly.
 *
 * Prefer a contract case over an entry. An entry is right when there is no
 * renderer path to drive (main-only or extension-only channel, test-only
 * channel, code with no renderer caller, reported for a delete decision), not when a case is merely
 * tedious to write.
 */

/** Registered main channels with no renderer contract case. */
export const CHANNEL_ALLOWLIST: Record<string, string> = {
  'ai:checkHardware':
    'WIRE-UP NEEDED — Story 23-0 hardware compatibility gate: handler + typed intelligence op exist, no UI calls it (tracked in deferred-work.md)',
  'ai:deleteApiKey':
    'KEEP (feature-flagged) — Story 29-4 cloud AI provider settings behind the build-time flag (ADR-0032; spec 91-3 ships no cloud AI); typed op exists, UI deferred in deferred-work.md',
  'ai:deleteLocalModel':
    'KEEP (feature-flagged) — Story 29-4 cloud AI provider settings behind the build-time flag (ADR-0032; spec 91-3 ships no cloud AI); typed op exists, UI deferred in deferred-work.md',
  'ai:getHardwareProfile':
    'WIRE-UP NEEDED — Story 23-0 hardware compatibility gate: handler + typed intelligence op exist, no UI calls it (tracked in deferred-work.md)',
  'ai:getLocalModelInfo':
    'KEEP (feature-flagged) — Story 29-4 cloud AI provider settings behind the build-time flag (ADR-0032; spec 91-3 ships no cloud AI); typed op exists, UI deferred in deferred-work.md',
  'ai:getLocalModelInfoV2':
    'KEEP (feature-flagged) — Story 29-4 cloud AI provider settings behind the build-time flag (ADR-0032; spec 91-3 ships no cloud AI); typed op exists, UI deferred in deferred-work.md',
  'ai:getMaskedApiKey':
    'KEEP (feature-flagged) — Story 29-4 cloud AI provider settings behind the build-time flag (ADR-0032; spec 91-3 ships no cloud AI); typed op exists, UI deferred in deferred-work.md',
  'ai:getPendingHardwareRecommendation':
    'WIRE-UP NEEDED — Story 23-0 hardware compatibility gate: handler + typed intelligence op exist, no UI calls it (tracked in deferred-work.md)',
  'ai:hasApiKey':
    'KEEP (feature-flagged) — Story 29-4 cloud AI provider settings behind the build-time flag (ADR-0032; spec 91-3 ships no cloud AI); typed op exists, UI deferred in deferred-work.md',
  'ai:redownloadLocalModel':
    'KEEP (feature-flagged) — Story 29-4 cloud AI provider settings behind the build-time flag (ADR-0032; spec 91-3 ships no cloud AI); typed op exists, UI deferred in deferred-work.md',
  'ai:resetHardwareProfile':
    'WIRE-UP NEEDED — Story 23-0 hardware compatibility gate: handler + typed intelligence op exist, no UI calls it (tracked in deferred-work.md)',
  'ai:resetUsage':
    'KEEP (feature-flagged) — Story 29-4 cloud AI provider settings behind the build-time flag (ADR-0032; spec 91-3 ships no cloud AI); typed op exists, UI deferred in deferred-work.md',
  'ai:saveApiKey':
    'KEEP (feature-flagged) — Story 29-4 cloud AI provider settings behind the build-time flag (ADR-0032; spec 91-3 ships no cloud AI); typed op exists, UI deferred in deferred-work.md',
  'ai:testConnection':
    'KEEP (feature-flagged) — Story 29-4 cloud AI provider settings behind the build-time flag (ADR-0032; spec 91-3 ships no cloud AI); typed op exists, UI deferred in deferred-work.md',
  'bulk-import:cancel-import':
    'KEEP (owner decision 2026-12-11) — Story 10-1 CSV import step, built but still not reached by the current import page (it uses upload/execute/history); stays for a later wire-up (DW-1132)',
  'bulk-import:detect-duplicates':
    'KEEP (owner decision 2026-12-11) — Story 10-1 CSV import step, built but still not reached by the current import page (it uses upload/execute/history); stays for a later wire-up (DW-1132)',
  'bulk-import:get-preview':
    'KEEP (owner decision 2026-12-11) — Story 10-1 CSV import step, built but still not reached by the current import page (it uses upload/execute/history); stays for a later wire-up (DW-1132)',
  'bulk-import:get-session':
    'KEEP (owner decision 2026-12-11) — Story 10-1 CSV import step, built but still not reached by the current import page (it uses upload/execute/history); stays for a later wire-up (DW-1132)',
  'calendar:listCalendars':
    'AD-31 hidden source (plugin:calendar): registered only with the hidden list off, and no renderer code invokes it',
  'calendar:syncNow':
    'AD-31 hidden source (plugin:calendar): registered only with the hidden list off, and no renderer code invokes it',
  'company:bulkEnrichment':
    'DW-151 deleted the stranded AIAssistantPanel tree, whose useBulkEnrichment (CompanyIntelligencePanel) was the only renderer caller; handler kept (backend untouched) — no renderer caller, propose delete',
  'contact:streamlined:validate':
    'KEEP — e2e tests/e2e/workflows/onboarding-manual-create-contact.spec.ts invokes it; no product renderer caller',
  'datasource:gmail:disconnect':
    'AD-31 hidden source (plugin:gmail): registered only with the hidden list off, and no renderer code invokes it',
  'datasource:gmail:refresh':
    'AD-31 hidden source (plugin:gmail): registered only with the hidden list off, and no renderer code invokes it',
  'datasource:gmail:scan:cancel':
    'AD-31 hidden source (plugin:gmail): registered only with the hidden list off, and no renderer code invokes it',
  'datasource:gmail:scan:progress':
    'AD-31 hidden source (plugin:gmail): registered only with the hidden list off, and no renderer code invokes it',
  'datasource:gmail:scan:start':
    'AD-31 hidden source (plugin:gmail): registered only with the hidden list off, and no renderer code invokes it',
  'datasource:gmail:scan:status':
    'AD-31 hidden source (plugin:gmail): registered only with the hidden list off, and no renderer code invokes it',
  'duplicate:unpin-field':
    'WIRE-UP NEEDED — pinning is live (duplicatePinClient.pinField) but nothing calls window.kg.duplicate.unpinField, so a pin cannot be undone from the UI',
  'entity:propagateRename':
    'WIRE-UP NEEDED — rewrites [[Old]] wiki links in notes when an entity is renamed (rich notes editor, 2d1a550b8); no rename flow calls it, so backlinks go stale',
  'gmail:getContactSuggestions':
    'DW-151 deleted the stranded AIAssistantPanel tree, whose useGmailSuggestions (GmailSuggestionsPanel) was the only renderer caller; handler kept (backend untouched) — no renderer caller, propose delete',
  'gmail:getRecentEmails':
    'DW-151 deleted the stranded AIAssistantPanel tree, whose GmailSyncPanel was the only renderer caller; handler kept (backend untouched) — no renderer caller, propose delete',
  'gmail:getUpcomingEvents':
    'DW-151 deleted the stranded AIAssistantPanel tree, whose GmailSyncPanel was the only renderer caller; handler kept (backend untouched) — no renderer caller, propose delete',
  'gmail:getUserProfile':
    'AD-31 hidden source (plugin:gmail): registered only with the hidden list off, and no renderer code invokes it',
  'gmail:refreshToken':
    'AD-31 hidden source (plugin:gmail): registered only with the hidden list off, and no renderer code invokes it',
  'gmail:rejectSuggestion':
    'DW-151 deleted the stranded AIAssistantPanel tree, whose useGmailSuggestions (GmailSuggestionsPanel) was the only renderer caller; handler kept (backend untouched) — no renderer caller, propose delete',
  'gmail:scan:last-timestamp':
    'DW-151 deleted the stranded AIAssistantPanel tree, whose useGmailScan (GmailSuggestionsPanel) was the only renderer caller; handler kept (backend untouched) — no renderer caller, propose delete',
  'kg:attribute:option:upsert':
    'KEEP (planned) — typed-records vertical slice contract (docs/05-implementation/2026-10-typed-records-vertical-slice/contract.md); typed records op exists, no UI yet',
  'kg:entity:query':
    'KEEP (planned) — story 21-2 task 3.2 (unchecked) plans the renderer caller; reached today only through window.kg.entity.query',
  'kg:extension-intent':
    'main-only: the macOS broker reaches the same executeExtensionIntent over ExtensionIntentSocketServer (JSON-RPC socket), not through the renderer — keep; the ipcMain registration itself has no renderer caller',
  'kg:intelligence:embedding:backfill':
    'WIRE-UP NEEDED — exposed on purpose in the Epic 45 Story 5 closeout (59a66aebb), but no UI calls window.kg.intelligence.embeddingBackfill',
  'kg:intelligence:embedding:coverage':
    'WIRE-UP NEEDED — exposed on purpose in the Epic 45 Story 5 closeout (59a66aebb), but no UI calls window.kg.intelligence.embeddingCoverage',
  'kg:linkedin-tab:destroy':
    'AD-31 hidden source (core): registered only with the hidden list off, and no renderer code invokes it',
  'kg:privacy:getAgentHostGrant':
    'KEEP (planned) — consent/privacy specs (spec-71-3) define this read; no UI caller yet',
  'kg:privacy:getConsent':
    'KEEP (planned) — consent/privacy specs (62-5, 62-6, spec-62-retro-23) define this read; no UI caller yet',
  'kg:privacy:getConsentHistory':
    'KEEP (planned) — consent/privacy specs (62-6, spec-dw-consent-history-integrity) define this read; no UI caller yet',
  'kg:privacy:verifyRequest':
    'KEEP (planned) — consent/privacy specs (6-11 no third-party data transmission) define this read; no UI caller yet',
  'kg:provenance:getByEntity':
    'WIRE-UP NEEDED — only data path for done Story 39.2/39.3 (merge source badge: field provenance); MergeModalContent.tsx:173 never passes provenance, so no UI calls it yet (DW-1132)',
  'kg:system:execTestSql':
    'e2e-only (suggestions-inbox.spec.ts): test-harness channel, no product caller',
  'kg:system:operation':
    "KEEP — live: FrontendLogger (src/renderer/services, outside the src/renderer/src site scan; imported by utils/logger.ts) forwards renderer logs through window.kg.system('log', …). The update-download fallback that also used it (action openExternal, never implemented) now calls systemClient.openExternal",
  'kg:system:resetTestState':
    'e2e-only (electron-app.fixture.ts): test-harness channel, no product caller',
  'kg:system:storageStats':
    'KEEP — DevTools diagnostic by design (story 40-4 AC2: window.kg.storageStats() from the console); no UI caller is intended',
  'kg:workflow:mergeEntities':
    'DW-151 deleted the stranded AIAssistantPanel tree, whose SmartMergeDialog (CompanyIntelligencePanel) was the only renderer caller; handler kept (backend untouched) — no renderer caller, propose delete',
  'linkedin:completeOAuth':
    'AD-31 hidden source (plugin:linkedin): registered only with the hidden list off, and no renderer code invokes it',
  'linkedin:dmaPullConnections':
    'AD-31 hidden source (plugin:linkedin): registered only with the hidden list off, and no renderer code invokes it',
  'linkedin:getConnections':
    'AD-31 hidden source (plugin:linkedin): registered only with the hidden list off, and no renderer code invokes it',
  'linkedin:getExtensionPath':
    'AD-31 hidden source (plugin:linkedin): registered only with the hidden list off, and no renderer code invokes it',
  'linkedin:getUserProfile':
    'AD-31 hidden source (plugin:linkedin): registered only with the hidden list off, and no renderer code invokes it',
  'macContacts:deleteSyncState':
    'KEEP — Apple Contacts plugin (story 36-1); consent-gated surface (epic 62), no UI caller yet',
  'macContacts:viewContacts':
    'KEEP — Apple Contacts plugin (story 36-1); consent-gated surface (epic 62, spec-dw-apple-consent-gated-surfaces), no UI caller yet',
  'merge:validate-selections':
    'WIRE-UP NEEDED — spec 004 task 3.3 (unchecked) plans the caller; reached today only through window.kg.merge.validateSelections',
  'suggestion:auditHistory':
    'e2e-only (suggestions-inbox.spec.ts): registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'suggestion:blockedEmails':
    'KEEP (planned) — sender screening rules (ADR-0055); no UI to list blocked senders yet',
  'suggestion:get':
    'e2e-only (suggestions-inbox.spec.ts): registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'suggestion:unblockEmail':
    'KEEP (planned) — sender screening rules (ADR-0055); no UI to unblock yet',
  'system:getAppInfo':
    'inline ipcMain.handle in src/main/index.ts; no renderer caller found by static scan — propose delete',
  'system:getServiceHealth':
    'inline ipcMain.handle in src/main/index.ts; no renderer caller found by static scan — propose delete',
  'system:isServiceReady':
    'inline ipcMain.handle in src/main/index.ts; no renderer caller found by static scan — propose delete',
};

/** Exposed `window.kg` functions no case exercises. */
export const PRELOAD_ALLOWLIST: Record<string, string> = {
  'activity.onProgress':
    'push-event subscription (main → renderer via ipcRenderer.on), not an invoke channel — outside this request/response contract',
  'contact.batchLastInteractions':
    'duplicate bridge: the renderer reaches contact:batchLastInteractions through a typed kg.invoke client (covered by its case); window.kg.contact.batchLastInteractions has no renderer caller — propose delete',
  'contact.bulkDelete':
    'duplicate bridge: the renderer reaches contact:bulkDelete through a typed kg.invoke client (covered by its case); window.kg.contact.bulkDelete has no renderer caller — propose delete',
  'contact.bulkExport':
    'duplicate bridge: the renderer reaches contact:bulkExport through a typed kg.invoke client (covered by its case); window.kg.contact.bulkExport has no renderer caller — propose delete',
  'contact.bulkRestore':
    'duplicate bridge: the renderer reaches contact:bulkRestore through a typed kg.invoke client (covered by its case); window.kg.contact.bulkRestore has no renderer caller — propose delete',
  'contact.bulkUpdateTags':
    'duplicate bridge: the renderer reaches contact:bulkUpdateTags through a typed kg.invoke client (covered by its case); window.kg.contact.bulkUpdateTags has no renderer caller — propose delete',
  'contact.changeCompany':
    'duplicate bridge: the renderer reaches contact:changeCompany through a typed kg.invoke client (covered by its case); window.kg.contact.changeCompany has no renderer caller — propose delete',
  'contact.getAvailableTags':
    'duplicate bridge: the renderer reaches contact:getAvailableTags through a typed kg.invoke client (covered by its case); window.kg.contact.getAvailableTags has no renderer caller — propose delete',
  'contact.getDetail':
    'duplicate bridge: the renderer reaches contact:getDetail through a typed kg.invoke client (covered by its case); window.kg.contact.getDetail has no renderer caller — propose delete',
  'contact.updateEmployment':
    'duplicate bridge: the renderer reaches contact:updateEmployment through a typed kg.invoke client (covered by its case); window.kg.contact.updateEmployment has no renderer caller — propose delete (e2e company-contacts-tab.spec.ts still calls it: migrate first)',
  'contact.updateTags':
    'duplicate bridge: the renderer reaches contact:updateTags through a typed kg.invoke client (covered by its case); window.kg.contact.updateTags has no renderer caller — propose delete',
  'duplicate.unpinField':
    'WIRE-UP NEEDED — pinning is live (duplicatePinClient.pinField); unpin (duplicate:unpin-field) has no UI caller',
  'entity.query':
    'KEEP (planned) — story 21-2 task 3.2 (unchecked) plans the renderer caller for kg:entity:query',
  'gmailScan.getContactSuggestions':
    'duplicate bridge: neither gmail:getContactSuggestions bridge has a renderer caller since DW-151 deleted useGmailSuggestions; window.kg.gmailScan.getContactSuggestions has no renderer caller — propose delete',
  'gmailScan.getProgress':
    'duplicate bridge: the renderer reaches gmail:scan:progress through a typed kg.invoke client (covered by its case); window.kg.gmailScan.getProgress has no renderer caller — propose delete',
  'gmailScan.onProgress':
    'push-event subscription (main → renderer via ipcRenderer.on), not an invoke channel — outside this request/response contract',
  'gmailScan.rejectSuggestion':
    'duplicate bridge: neither gmail:rejectSuggestion bridge has a renderer caller since DW-151 deleted useGmailSuggestions; window.kg.gmailScan.rejectSuggestion has no renderer caller — propose delete',
  'intelligence.embeddingBackfill':
    'WIRE-UP NEEDED — Epic 45 Story 5 closeout (59a66aebb) exposed kg:intelligence:embedding:backfill; no UI caller yet',
  'intelligence.embeddingCoverage':
    'WIRE-UP NEEDED — Epic 45 Story 5 closeout (59a66aebb) exposed kg:intelligence:embedding:coverage; no UI caller yet',
  'merge.validateSelections':
    'WIRE-UP NEEDED — spec 004 task 3.3 (unchecked) plans the caller for merge:validate-selections',
  'provenance.getByEntity':
    'WIRE-UP NEEDED — only data path for done Story 39.2/39.3 (merge source badge: field provenance); MergeModalContent.tsx:173 never passes provenance, so nothing calls window.kg.provenance.getByEntity yet (DW-1132)',
  'relation.findRelations':
    'duplicate bridge: the renderer reaches kg:relation:query through a typed kg.invoke client (covered by its case); window.kg.relation.findRelations has no renderer caller — propose delete (e2e employment-edit.spec.ts still calls it: migrate first)',
  resetTestState:
    'test-harness function: the e2e fixture (electron-app.fixture.ts) resets state between tests; no product caller by design',
  'search.findAllPaths':
    'duplicate bridge: the renderer reaches kg:search:findAllPaths through a typed kg.invoke client (covered by its case); window.kg.search.findAllPaths has no renderer caller — propose delete',
  'search.findPath':
    'duplicate bridge: the renderer reaches kg:search:findPath through a typed kg.invoke client (covered by its case); window.kg.search.findPath has no renderer caller — propose delete',
  'search.fullText':
    'duplicate bridge: the renderer reaches kg:search:fullText through a typed kg.invoke client (covered by its case); window.kg.search.fullText has no renderer caller — propose delete',
  'search.getConnectionDegrees':
    'duplicate bridge: the renderer reaches kg:search:getConnectionDegrees through a typed kg.invoke client (covered by its case); window.kg.search.getConnectionDegrees has no renderer caller — propose delete',
  'search.getConnectionsByDegree':
    'duplicate bridge: the renderer reaches kg:search:getConnectionsByDegree through a typed kg.invoke client (covered by its case); window.kg.search.getConnectionsByDegree has no renderer caller — propose delete',
  'search.hybrid':
    'duplicate bridge: the renderer reaches kg:search:hybrid through a typed kg.invoke client (covered by its case); window.kg.search.hybrid has no renderer caller — propose delete',
  'search.semantic':
    'duplicate bridge: the renderer reaches kg:search:semantic through a typed kg.invoke client (covered by its case); window.kg.search.semantic has no renderer caller — propose delete',
  'settings.getAll':
    'duplicate bridge: the renderer reaches kg:settings:getAll through a typed kg.invoke client (covered by its case); window.kg.settings.getAll has no renderer caller — propose delete',
  'settings.update':
    'duplicate bridge: the renderer reaches kg:settings:update through a typed kg.invoke client (covered by its case); window.kg.settings.update has no renderer caller — propose delete',
  storageStats:
    'KEEP — DevTools diagnostic by design (story 40-4 AC2); no UI caller is intended',
  system:
    "KEEP — live: FrontendLogger (src/renderer/services, outside the src/renderer/src site scan; imported by utils/logger.ts) forwards renderer logs through window.kg.system('log', …). The update-download fallback that also used it (action openExternal, never implemented) now calls systemClient.openExternal",
  'workflow.createContact':
    'duplicate bridge: the renderer reaches kg:workflow:createContact through a typed kg.invoke client (covered by its case); window.kg.workflow.createContact has no renderer caller — propose delete (e2e employment-edit.spec.ts still calls it: migrate first)',
  'workflow.mergeEntities':
    'duplicate bridge: the renderer reaches kg:workflow:mergeEntities through a typed kg.invoke client (covered by its case); window.kg.workflow.mergeEntities has no renderer caller — propose delete',
  'workflow.updateContact':
    'duplicate bridge: the renderer reaches kg:workflow:updateContact through a typed kg.invoke client (covered by its case); window.kg.workflow.updateContact has no renderer caller — propose delete',
};

/** Renderer call sites (see rendererSites.ts) with no case. */
export const SITE_ALLOWLIST: Record<string, string> = {
  'companyClient.createFromSuggestions':
    '#738: CompanyService.createFromSuggestions has no caller (only CompanyService.create/search are used); company:createFromSuggestions is unserved (ipc-mirror-baseline.json) \u2014 propose delete',
  'companyClient.enhanceWithAI':
    '#738: CompanyIntelligencePanel is mounted only by AIAssistantPanel, which nothing imports (useCompanyIntelligence); company:enhanceWithAI is unserved (ipc-mirror-baseline.json) \u2014 propose delete',
  'companyClient.enqueueBulkEnrichment':
    '#738: CompanyIntelligencePanel is mounted only by AIAssistantPanel, which nothing imports (useCompanyIntelligence); company:enqueueBulkEnrichment is unserved (ipc-mirror-baseline.json) \u2014 propose delete',
  'companyClient.enqueueCompanyExtraction':
    '#738: CompanyIntelligencePanel is mounted only by AIAssistantPanel, which nothing imports (useCompanyIntelligence); company:enqueueCompanyExtraction is unserved (ipc-mirror-baseline.json) \u2014 propose delete',
  'companyClient.enqueueDeduplicationScan':
    '#738: CompanyIntelligencePanel is mounted only by AIAssistantPanel, which nothing imports (useCompanyIntelligence); company:enqueueDeduplicationScan is unserved (ipc-mirror-baseline.json) \u2014 propose delete',
  'companyClient.extractFromContacts':
    '#738: CompanyService.extractFromContacts has no caller (only CompanyService.create/search are used); company:extractFromContacts is unserved (ipc-mirror-baseline.json) \u2014 propose delete',
  'companyClient.getJobProgress':
    '#738: CompanyIntelligencePanel is mounted only by AIAssistantPanel, which nothing imports (useCompanyIntelligence); company:getJobProgress is unserved (ipc-mirror-baseline.json) \u2014 propose delete',
  'companyClient.processAllContacts':
    '#738: useCompaniesLogic.handleAIRefresh is returned but no page uses it, and CompanyService.processAllContacts has no caller; company:processAllContacts is unserved (ipc-mirror-baseline.json) \u2014 propose delete',
  'contactClient.create':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:create is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.delete':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:delete is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.findDuplicates':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:findDuplicates is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.getAll':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:getAll is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.getByCompany':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:getByCompany is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.getById':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:getById is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.getNavigation':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:getNavigation is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.search':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:search is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.searchByEmail':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:searchByEmail is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.searchByPhone':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:searchByPhone is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.update':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:update is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactStreamlinedClient.companyConfirmation':
    '#747 double-dead company-confirmation flow; contact:streamlined:companyConfirmation is unserved (ipc-mirror-baseline.json) \u2014 delete both halves together',
  'kg.activity.onProgress':
    'push-event subscription (main \u2192 renderer via ipcRenderer.on), not an invoke channel \u2014 outside this request/response contract',
  'kg.gmailScan.onProgress':
    'push-event subscription (main \u2192 renderer via ipcRenderer.on), not an invoke channel \u2014 outside this request/response contract',
  'kg.off':
    'push-event subscription (main \u2192 renderer via ipcRenderer.on), not an invoke channel \u2014 outside this request/response contract',
  'kg.on':
    'push-event subscription (main \u2192 renderer via ipcRenderer.on), not an invoke channel \u2014 outside this request/response contract',
  'kg.removeAllListeners':
    'push-event subscription (main \u2192 renderer via ipcRenderer.on), not an invoke channel \u2014 outside this request/response contract',
};

/**
 * Typed-client methods (ipc/clients.ts) whose `ns:method` channel main does
 * not register and that no renderer code calls. A method the renderer does
 * call is explained by its SITE_ALLOWLIST entry instead. Deleting a method
 * (or registering its channel) makes its entry stale.
 */
export const DECLARED_CLIENT_ALLOWLIST: Record<string, string> = {
  'companyClient.addNote':
    'declared on CompanyOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'companyClient.create':
    'declared on CompanyOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'companyClient.delete':
    'declared on CompanyOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'companyClient.deleteNote':
    'declared on CompanyOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'companyClient.getAll':
    'declared on CompanyOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'companyClient.getById':
    'declared on CompanyOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'companyClient.getNotes':
    'declared on CompanyOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'companyClient.update':
    'declared on CompanyOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'contactQuickClient.create':
    'declared on ContactQuickOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'contactStreamlinedClient.checkDuplicates':
    'declared on ContactStreamlinedOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'duplicateClient.createBatch':
    'declared on DuplicateOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'duplicateClient.findAll':
    'declared on DuplicateOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'duplicateClient.findForEntity':
    'declared on DuplicateOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'duplicateClient.getBatchQueue':
    'declared on DuplicateOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'duplicateClient.getGroup':
    'declared on DuplicateOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'duplicateClient.getGroups':
    'declared on DuplicateOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'duplicateClient.markReviewed':
    'declared on DuplicateOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'gmailScanClient.status':
    'declared on GmailScanOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'linkedinClient.clearCredentials':
    'declared on LinkedInOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'linkedinClient.manual-login':
    'declared on LinkedInOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'linkedinClient.profileSelected':
    'declared on LinkedInOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'mergeClient.canUndo':
    'declared on MergeOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'mergeClient.getHistory':
    'declared on MergeOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'mergeClient.getRecent':
    'declared on MergeOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'mergeClient.getSnapshots':
    'declared on MergeOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
  'mergeClient.restoreFromSnapshot':
    'declared on MergeOperations, no renderer caller, channel unregistered \u2014 delete the method (DW-1292)',
};

/**
 * Channels a contract case targets that production never registers, because
 * an AD-31 hidden source keeps them out (src/shared/hiddenSources.ts). The
 * value is the source that gates the channel (`a|b`: registered while any of
 * them is unhidden). The guard recomputes the gate by booting production with
 * one source unhidden at a time: an undeclared, mis-attributed or stale entry
 * fails, so a channel that silently drops out of production registration
 * cannot pass as covered.
 */
export const HIDDEN_SOURCE_CHANNELS: Record<string, string> = {
  'calendar:connect': 'calendar',
  'calendar:disconnect': 'calendar',
  'calendar:getStatus': 'calendar',
  'calendar:refresh': 'calendar',
  'gmail:completeOAuth': 'gmail',
  'gmail:disconnect': 'gmail',
  'gmail:forceReloadCredentials': 'gmail',
  'gmail:getStatus': 'gmail',
  'gmail:refresh': 'gmail',
  'gmail:scan:cancel': 'gmail',
  'gmail:scan:createSuggestions': 'gmail',
  'gmail:scan:progress': 'gmail',
  'gmail:scan:start': 'gmail',
  'gmail:startOAuth': 'gmail',
  'kg:linkedin-tab:apply-diff': 'linkedin',
  'kg:linkedin-tab:attach': 'linkedin',
  'kg:linkedin-tab:check-updates': 'linkedin',
  'kg:linkedin-tab:detach': 'linkedin',
  'kg:linkedin-tab:enrich': 'linkedin',
  'kg:linkedin-tab:focus': 'linkedin',
  'kg:linkedin-tab:navigate-search': 'linkedin',
  'kg:linkedin-tab:resize': 'linkedin',
  'kg:linkedin-tab:sign-out': 'linkedin',
  'kg:linkedin-tab:status': 'linkedin',
  'kg:workflow:runEmailTagExtraction': 'gmail|calendar',
  'linkedin:disconnect': 'linkedin',
  'linkedin:dmaDisconnect': 'linkedin',
  'linkedin:dmaGetStatus': 'linkedin',
  'linkedin:dmaSetAttestation': 'linkedin',
  'linkedin:dmaSetAutoSync': 'linkedin',
  'linkedin:dmaSetCadence': 'linkedin',
  'linkedin:dmaStartOAuth': 'linkedin',
  'linkedin:getApiPort': 'linkedin',
  'linkedin:getCaptureDiagnostics': 'linkedin',
  'linkedin:getExtensionCaptureConsent': 'linkedin',
  'linkedin:getStatus': 'linkedin',
  'linkedin:healthCheck': 'linkedin',
  'linkedin:openExtensionFolder': 'linkedin',
  'linkedin:refreshConnection': 'linkedin',
  'linkedin:searchWithManualSelection': 'linkedin',
  'linkedin:setExtensionCaptureConsent': 'linkedin',
  'linkedin:startOAuth': 'linkedin',
  'outlook:disconnect': 'outlook',
  'outlook:getAppRegistration': 'outlook',
  'outlook:getStatus': 'outlook',
  'outlook:getSyncHealth': 'outlook',
  'outlook:getSyncStatus': 'outlook',
  'outlook:setAppRegistration': 'outlook',
  'outlook:startOAuth': 'outlook',
  'outlook:sync': 'outlook',
};
