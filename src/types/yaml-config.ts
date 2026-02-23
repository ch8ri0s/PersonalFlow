// SPDX-License-Identifier: EUPL-1.2
// yaml-config.ts

export interface ContactEnrichmentConfig {
  prompt_template: string;
  fields_to_enrich: string[];
  highlight_changes: boolean;
  [key: string]: any;
}

export interface CompanyTrackingConfig {
  prompt_template: string;
  show_previous_companies: boolean;
  [key: string]: any;
}
