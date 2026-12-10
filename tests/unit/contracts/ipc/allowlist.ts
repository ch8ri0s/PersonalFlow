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
  'ai:analyzeDuplicates':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:checkHardware':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:deleteApiKey':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:deleteLocalModel':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:enrichEntity':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:extractEntities':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:generateEmbedding':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:generateText':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:getHardwareProfile':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:getLocalModelInfo':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:getLocalModelInfoV2':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:getMaskedApiKey':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:getPendingHardwareRecommendation':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:getStats':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:getStatus':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:hasApiKey':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:parseHtml':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:redownloadLocalModel':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:resetHardwareProfile':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:resetUsage':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:saveApiKey':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'ai:testConnection':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'bulk-import:cancel-import':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'bulk-import:detect-duplicates':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'bulk-import:get-preview':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'bulk-import:get-session':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'calendar:listCalendars':
    'AD-31 hidden source (plugin:calendar): registered only with the hidden list off, and no renderer code invokes it',
  'calendar:syncNow':
    'AD-31 hidden source (plugin:calendar): registered only with the hidden list off, and no renderer code invokes it',
  'connector:get-all-analytics':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'connector:get-all-health':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'connector:get-health':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'connector:get-metadata':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'connector:get-performance-trends':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'connector:get-rate-limit':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'connector:list-by-type':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'connector:sync':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'connector:validate':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'contact:addContactMethod':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'contact:autoTag':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'contact:batch:create':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'contact:checkDuplicatesWithDecision':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'contact:enhance':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'contact:export':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'contact:getDeduplicationConfig':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'contact:getRelationships':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'contact:import':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'contact:streamlined:checkDuplicates':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'contact:streamlined:validate':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'contact:updateDeduplicationPrompt':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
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
    'reached only through window.kg.duplicate.unpinField, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'entity:propagateRename':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'gmail:getUserProfile':
    'AD-31 hidden source (plugin:gmail): registered only with the hidden list off, and no renderer code invokes it',
  'gmail:refreshToken':
    'AD-31 hidden source (plugin:gmail): registered only with the hidden list off, and no renderer code invokes it',
  'gmail:scan:status':
    'reached only through window.kg.gmailScan.getStatus, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:attribute:option:upsert':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'kg:entity:createWithDuplicateCheck':
    'reached only through window.kg.entity.createWithDuplicateCheck, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:entity:query':
    'reached only through window.kg.entity.query, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:entity:search':
    'reached only through window.kg.entity.search, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:extension-intent':
    'main-only: the macOS broker reaches the same executeExtensionIntent over ExtensionIntentSocketServer (JSON-RPC socket), not through the renderer — keep; the ipcMain registration itself has no renderer caller',
  'kg:intelligence:embedding:backfill':
    'reached only through window.kg.intelligence.embeddingBackfill, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:intelligence:embedding:coverage':
    'reached only through window.kg.intelligence.embeddingCoverage, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:intelligence:enrichEntity':
    'reached only through window.kg.intelligence.enrichEntity, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:intelligence:extractEntities':
    'reached only through window.kg.intelligence.extractEntities, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:intelligence:generateEmbedding':
    'reached only through window.kg.intelligence.generateEmbedding, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:linkedin-tab:destroy':
    'AD-31 hidden source (core): registered only with the hidden list off, and no renderer code invokes it',
  'kg:privacy:getAgentHostGrant':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'kg:privacy:getConsent':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'kg:privacy:getConsentHistory':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'kg:privacy:verifyRequest':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'kg:provenance:getByEntity':
    'reached only through window.kg.provenance.getByEntity, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:relation:delete':
    'reached only through window.kg.relation.delete, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:relation:get':
    'reached only through window.kg.relation.get, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:search:byEmail':
    'reached only through window.kg.search.byEmail, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:search:byName':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'kg:search:byPhone':
    'reached only through window.kg.search.byPhone, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:search:duplicates':
    'reached only through window.kg.search.duplicates, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:settings:batchUpdate':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'kg:settings:exportDatabase':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'kg:system:execTestSql':
    'e2e-only (suggestions-inbox.spec.ts): test-harness channel, no product caller',
  'kg:system:resetTestState':
    'e2e-only (electron-app.fixture.ts): test-harness channel, no product caller',
  'kg:system:storageStats':
    'reached only through window.kg.storageStats, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:workflow:deduplicateAll':
    'reached only through window.kg.workflow.deduplicateAll, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:workflow:findMergeCandidates':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'kg:workflow:import':
    'reached only through window.kg.workflow.importData, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'kg:workflow:previewMerge':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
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
  'linkedin:refreshConnection':
    'AD-31 hidden source (plugin:linkedin): registered only with the hidden list off, and no renderer code invokes it',
  'macContacts:deleteSyncState':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'macContacts:getPermissionStatus':
    'e2e-only (settings-integrations-apple-contacts.spec.ts): registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'macContacts:viewContacts':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'merge:validate-selections':
    'reached only through window.kg.merge.validateSelections, which no renderer code calls (static scan) — propose deleting bridge + handler',
  'suggestion:auditHistory':
    'e2e-only (suggestions-inbox.spec.ts): registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'suggestion:blockedEmails':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'suggestion:get':
    'e2e-only (suggestions-inbox.spec.ts): registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'suggestion:isEmailBlocked':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'suggestion:unblockEmail':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
  'system:getAppInfo':
    'inline ipcMain.handle in src/main/index.ts; no renderer caller found by static scan — propose delete',
  'system:getServiceHealth':
    'inline ipcMain.handle in src/main/index.ts; no renderer caller found by static scan — propose delete',
  'system:isServiceReady':
    'inline ipcMain.handle in src/main/index.ts; no renderer caller found by static scan — propose delete',
  'version:getStatus':
    'registered, but no renderer caller found by static scan (no client call, preload function or literal kg.invoke) — propose delete or wire after a main-side caller check',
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
    'no renderer caller found by static scan, and duplicate:unpin-field has none either (static scan) — propose delete',
  'entity.createWithDuplicateCheck':
    'no renderer caller found by static scan, and kg:entity:createWithDuplicateCheck has none either (static scan) — propose delete',
  'entity.query':
    'no renderer caller found by static scan, and kg:entity:query has none either (static scan) — propose delete',
  'entity.search':
    'no renderer caller found by static scan, and kg:entity:search has none either (static scan) — propose delete',
  'gmailScan.getContactSuggestions':
    'duplicate bridge: the renderer reaches gmail:getContactSuggestions through a typed kg.invoke client (covered by its case); window.kg.gmailScan.getContactSuggestions has no renderer caller — propose delete',
  'gmailScan.getProgress':
    'duplicate bridge: the renderer reaches gmail:scan:progress through a typed kg.invoke client (covered by its case); window.kg.gmailScan.getProgress has no renderer caller — propose delete',
  'gmailScan.getStatus':
    'no renderer caller found by static scan, and gmail:scan:status has none either (static scan) — propose delete',
  'gmailScan.onProgress':
    'push-event subscription (main → renderer via ipcRenderer.on), not an invoke channel — outside this request/response contract',
  'gmailScan.rejectSuggestion':
    'duplicate bridge: the renderer reaches gmail:rejectSuggestion through a typed kg.invoke client (covered by its case); window.kg.gmailScan.rejectSuggestion has no renderer caller — propose delete',
  'intelligence.embeddingBackfill':
    'no renderer caller found by static scan, and kg:intelligence:embedding:backfill has none either (static scan) — propose delete',
  'intelligence.embeddingCoverage':
    'no renderer caller found by static scan, and kg:intelligence:embedding:coverage has none either (static scan) — propose delete',
  'intelligence.enrichEntity':
    'no renderer caller found by static scan, and kg:intelligence:enrichEntity has none either (static scan) — propose delete',
  'intelligence.extractEntities':
    'no renderer caller found by static scan, and kg:intelligence:extractEntities has none either (static scan) — propose delete',
  'intelligence.generateEmbedding':
    'no renderer caller found by static scan, and kg:intelligence:generateEmbedding has none either (static scan) — propose delete',
  'merge.validateSelections':
    'no renderer caller found by static scan, and merge:validate-selections has none either (static scan) — propose delete',
  'provenance.getByEntity':
    'no renderer caller found by static scan, and kg:provenance:getByEntity has none either (static scan) — propose delete',
  'relation.delete':
    'no renderer caller found by static scan, and kg:relation:delete has none either (static scan) — propose delete',
  'relation.findRelations':
    'duplicate bridge: the renderer reaches kg:relation:query through a typed kg.invoke client (covered by its case); window.kg.relation.findRelations has no renderer caller — propose delete (e2e employment-edit.spec.ts still calls it: migrate first)',
  'relation.get':
    'no renderer caller found by static scan, and kg:relation:get has none either (static scan) — propose delete',
  resetTestState:
    'test-harness function: the e2e fixture (electron-app.fixture.ts) resets state between tests; no product caller by design',
  'search.byEmail':
    'no renderer caller found by static scan, and kg:search:byEmail has none either (static scan) — propose delete',
  'search.byPhone':
    'no renderer caller found by static scan, and kg:search:byPhone has none either (static scan) — propose delete',
  'search.duplicates':
    'no renderer caller found by static scan, and kg:search:duplicates has none either (static scan) — propose delete',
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
    'no renderer caller found by static scan, and kg:system:storageStats has none either (static scan) — propose delete',
  'workflow.createContact':
    'duplicate bridge: the renderer reaches kg:workflow:createContact through a typed kg.invoke client (covered by its case); window.kg.workflow.createContact has no renderer caller — propose delete (e2e employment-edit.spec.ts still calls it: migrate first)',
  'workflow.deduplicateAll':
    'no renderer caller found by static scan, and kg:workflow:deduplicateAll has none either (static scan) — propose delete',
  'workflow.importData':
    'no renderer caller found by static scan, and kg:workflow:import has none either (static scan) — propose delete',
  'workflow.mergeEntities':
    'duplicate bridge: the renderer reaches kg:workflow:mergeEntities through a typed kg.invoke client (covered by its case); window.kg.workflow.mergeEntities has no renderer caller — propose delete',
  'workflow.updateContact':
    'duplicate bridge: the renderer reaches kg:workflow:updateContact through a typed kg.invoke client (covered by its case); window.kg.workflow.updateContact has no renderer caller — propose delete',
};

/** Renderer call sites (see rendererSites.ts) with no case. */
export const SITE_ALLOWLIST: Record<string, string> = {
  'companyClient.batchCreateCompanies':
    '#738: CompanyIntelligencePanel is mounted only by AIAssistantPanel, which nothing imports (CompanyExtractionDialog \u2192 useCompanyExtraction); company:batchCreateCompanies is unserved (ipc-mirror-baseline.json) \u2014 propose delete',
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
  'companyClient.extractCompaniesForReview':
    '#738: CompanyIntelligencePanel is mounted only by AIAssistantPanel, which nothing imports (CompanyExtractionDialog \u2192 useCompanyExtraction); company:extractCompaniesForReview is unserved (ipc-mirror-baseline.json) \u2014 propose delete',
  'companyClient.extractFromContacts':
    '#738: CompanyService.extractFromContacts has no caller (only CompanyService.create/search are used); company:extractFromContacts is unserved (ipc-mirror-baseline.json) \u2014 propose delete',
  'companyClient.getJobProgress':
    '#738: CompanyIntelligencePanel is mounted only by AIAssistantPanel, which nothing imports (useCompanyIntelligence); company:getJobProgress is unserved (ipc-mirror-baseline.json) \u2014 propose delete',
  'companyClient.processAllContacts':
    '#738: useCompaniesLogic.handleAIRefresh is returned but no page uses it, and CompanyService.processAllContacts has no caller; company:processAllContacts is unserved (ipc-mirror-baseline.json) \u2014 propose delete',
  'contactClient.autoTag':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); the channel is registered but this caller is unreachable \u2014 propose delete with ContactService',
  'contactClient.create':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:create is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.delete':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:delete is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.export':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); the channel is registered but this caller is unreachable \u2014 propose delete with ContactService',
  'contactClient.findDuplicates':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:findDuplicates is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.getAll':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:getAll is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.getByCompany':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:getByCompany is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.getById':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:getById is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.getDeduplicationConfig':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); the channel is registered but this caller is unreachable \u2014 propose delete with ContactService',
  'contactClient.getNavigation':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); contact:getNavigation is unserved (ipc-mirror-baseline.json) \u2014 propose delete with ContactService',
  'contactClient.import':
    '#743 dead domain-service layer: called only from services/domain/ContactService.ts, which nothing imports (the services/domain barrel has no importer); the channel is registered but this caller is unreachable \u2014 propose delete with ContactService',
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
  'kg.publicLinkedIn.enhanceContact':
    'window.kg.publicLinkedIn is not exposed by the preload, so this optional call (useContactEnhancement) is a permanent no-op \u2014 dead, propose delete',
  'kg.removeAllListeners':
    'push-event subscription (main \u2192 renderer via ipcRenderer.on), not an invoke channel \u2014 outside this request/response contract',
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
  'gmail:getContactSuggestions': 'gmail',
  'gmail:getRecentEmails': 'gmail',
  'gmail:getStatus': 'gmail',
  'gmail:getUpcomingEvents': 'gmail',
  'gmail:refresh': 'gmail',
  'gmail:rejectSuggestion': 'gmail',
  'gmail:scan:cancel': 'gmail',
  'gmail:scan:createSuggestions': 'gmail',
  'gmail:scan:last-timestamp': 'gmail',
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
