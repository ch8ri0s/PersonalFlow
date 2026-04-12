// SPDX-License-Identifier: EUPL-1.2

/**
 * LinkedIn event payloads.
 * Channel prefix: 'linkedin' → 'linkedin:progress', 'linkedin:debug', etc.
 */

export interface LinkedInProgressPayload {
  currentStep: string;
  message: string;
  progress: number;
  detail?: string;
}

export interface LinkedInEvents {
  progress: LinkedInProgressPayload;
  debug: Record<string, unknown>;
  profileCandidates: Array<Record<string, unknown>>;
  'contact-imported': {
    contact: {
      properties: {
        first_name: string;
        last_name: string;
        company?: string;
        job_title?: string;
      };
    };
  };
}
