// SPDX-License-Identifier: EUPL-1.2
/** Every IPC contract case, one module per renderer client family. */
import type { ContractCase } from '../contract';
import { appleSyncCases } from './appleSync.cases';
import { chatCases } from './chat.cases';
import { companyCases } from './company.cases';
import { contactCases } from './contact.cases';
import { duplicateCases } from './duplicate.cases';
import { entityCases } from './entity.cases';
import { graphCases } from './graph.cases';
import { appCases } from './app.cases';
import { linkedinTabCases } from './linkedinTab.cases';
import { integrationStatusCases } from './integrationStatus.cases';
import { searchCases } from './search.cases';
import { integrationCases } from './integrations.cases';
import { intelligenceCases } from './intelligence.cases';
import { mergeCases } from './merge.cases';
import { privacyCases } from './privacy.cases';
import { settingsCases } from './settings.cases';

export function allCases(): ContractCase[] {
  return [
    ...mergeCases(),
    ...contactCases(),
    ...companyCases(),
    ...duplicateCases(),
    ...chatCases(),
    ...privacyCases(),
    ...intelligenceCases(),
    ...settingsCases(),
    ...entityCases(),
    ...appleSyncCases(),
    ...integrationCases(),
    ...searchCases(),
    ...graphCases(),
    ...appCases(),
    ...linkedinTabCases(),
    ...integrationStatusCases(),
  ];
}
