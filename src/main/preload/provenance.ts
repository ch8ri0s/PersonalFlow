// SPDX-License-Identifier: EUPL-1.2
/**
 * Provenance sub-API: kg:provenance:* channels.
 * Epic 39: Visible Provenance.
 */
import { ipcRenderer } from 'electron';

export const provenanceAPI = {
  getByEntity: (entityId: string) =>
    ipcRenderer.invoke('kg:provenance:getByEntity', { entity_id: entityId }),
};
