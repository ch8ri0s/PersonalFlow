// SPDX-License-Identifier: LicenseRef-PersonalFLOW-Commercial
/**
 * LinkedIn DMA (Digital Markets Act) Consent Flow — shared constants.
 *
 * Story 59.1: the DMA connector is a SECOND, fully independent OAuth
 * identity from the extension's `linkedin` connector. It uses its own
 * OAuth scope, its own keychain service name, and its own Integration/
 * Consent entity markers so extension-path queries (`provider: 'linkedin'`)
 * never match DMA records, and vice versa.
 */

/** LinkedIn's Member Data Portability API scope (EEA/CH DMA data portability). */
export const DMA_SCOPE = 'r_dma_portability_3rd_party';

/** OS keychain service name for DMA OAuth tokens — distinct from the
 * extension's 'personalflow-linkedin-oauth'. */
export const DMA_KEYCHAIN_SERVICE = 'personalflow-linkedin-dma-oauth';

/** Consent entity `consent_type` for DMA data-portability consent. */
export const DMA_CONSENT_TYPE = 'linkedin_dma';

/** Integration entity `integration_type` AND `provider` for the DMA
 * connector — using the same value for both keeps extension queries
 * (`{ provider: 'linkedin' }`) from ever matching a DMA Integration. */
export const DMA_INTEGRATION_TYPE = 'linkedin_dma';

/** ConnectorRegistry name for the DMA connector. */
export const DMA_CONNECTOR_NAME = 'linkedin_dma';

/** SourceConnector value used for DMA-sourced contact_source_records rows. */
export const DMA_SOURCE_CONNECTOR = 'linkedin_api';

/** Maximum consent lifetime, in days, regardless of what LinkedIn reports. */
export const DMA_MAX_CONSENT_LIFETIME_DAYS = 365;

/** Days before expiry at which a DMA consent is considered "expiring soon". */
export const DMA_RECONSENT_THRESHOLD_DAYS = 30;

/** Settings key for the user's self-attested EEA/CH geo eligibility. */
export const DMA_ATTESTATION_SETTING_KEY = 'linkedin_dma_geo_attestation';
