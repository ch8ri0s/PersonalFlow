// SPDX-License-Identifier: EUPL-1.2
export {
  NOOP_GRAPH_CHANGE_PORT,
  createRecordingGraphChangePort,
  type GraphChange,
  type GraphChangeOperation,
  type GraphChangePort,
  type RecordingGraphChangePort,
} from './GraphChangePort';
export { withAfterCommitDelivery } from './withAfterCommitDelivery';
export {
  deferToCommit,
  openGraphChangeScope,
  type GraphChangeScope,
} from './graphChangeScope';
export {
  GRAPH_CHANGE_SILENT_ENTITY_TYPES,
  emitEntityChanges,
  type ChangedEntityRef,
} from './entityGraphChange';
