// SPDX-License-Identifier: EUPL-1.2
/**
 * Declarative definitions for the default system metrics registered on
 * service initialization (Knowledge Graph, service, IPC, database, error and
 * AI metrics). Modeled as data so the service can register them with a loop.
 */

export type DefaultMetricDefinition =
  | { kind: 'counter'; name: string; help: string; labels?: string[] }
  | { kind: 'histogram'; name: string; help: string; labels?: string[] }
  | { kind: 'gauge'; name: string; help: string; labels?: string[] };

export const DEFAULT_METRIC_DEFINITIONS: DefaultMetricDefinition[] = [
  // Knowledge Graph metrics
  {
    kind: 'counter',
    name: 'kg_entity_created_total',
    help: 'Total entities created',
    labels: ['type'],
  },
  {
    kind: 'counter',
    name: 'kg_entity_updated_total',
    help: 'Total entities updated',
    labels: ['type'],
  },
  {
    kind: 'counter',
    name: 'kg_entity_deleted_total',
    help: 'Total entities deleted',
    labels: ['type'],
  },
  {
    kind: 'counter',
    name: 'kg_relation_created_total',
    help: 'Total relations created',
    labels: ['type'],
  },
  {
    kind: 'histogram',
    name: 'kg_operation_duration_ms',
    help: 'Knowledge Graph operation duration in milliseconds',
    labels: ['service', 'operation'],
  },
  {
    kind: 'gauge',
    name: 'kg_cache_size',
    help: 'Current cache size',
    labels: ['service'],
  },
  {
    kind: 'gauge',
    name: 'kg_cache_hit_rate',
    help: 'Cache hit rate',
    labels: ['service'],
  },

  // Service metrics
  {
    kind: 'counter',
    name: 'service_requests_total',
    help: 'Total service requests',
    labels: ['service', 'operation', 'status'],
  },
  {
    kind: 'histogram',
    name: 'service_request_duration_ms',
    help: 'Service request duration',
    labels: ['service', 'operation'],
  },

  // IPC metrics
  {
    kind: 'counter',
    name: 'ipc_requests_total',
    help: 'Total IPC requests',
    labels: ['channel', 'status'],
  },
  {
    kind: 'histogram',
    name: 'ipc_request_duration_ms',
    help: 'IPC request duration',
    labels: ['channel'],
  },

  // Database metrics
  {
    kind: 'counter',
    name: 'db_queries_total',
    help: 'Total database queries',
    labels: ['operation', 'table'],
  },
  {
    kind: 'histogram',
    name: 'db_query_duration_ms',
    help: 'Database query duration',
    labels: ['operation'],
  },
  {
    kind: 'gauge',
    name: 'db_connection_pool_size',
    help: 'Database connection pool size',
  },

  // Error metrics
  {
    kind: 'counter',
    name: 'errors_total',
    help: 'Total errors',
    labels: ['service', 'error_type'],
  },

  // AI metrics
  {
    kind: 'counter',
    name: 'ai_inference_total',
    help: 'Total AI inferences',
    labels: ['model'],
  },
  {
    kind: 'histogram',
    name: 'ai_inference_duration_ms',
    help: 'AI inference duration',
    labels: ['model'],
  },
];
