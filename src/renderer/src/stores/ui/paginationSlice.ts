// SPDX-License-Identifier: EUPL-1.2
/**
 * Pagination slice — per-table pagination state (contacts/companies) persisted
 * to localStorage and validated on read via {@link storedPaginationSchema}.
 */

import { z } from 'zod';

import type { PaginationSort, PaginationSlice, UISliceCreator } from './types';

const defaultPaginationState = {
  contacts: { pageIndex: 0, pageSize: 20, sort: null as PaginationSort },
  companies: { pageIndex: 0, pageSize: 20, sort: null as PaginationSort },
};

export const paginationStateSchema = z.object({
  pageIndex: z.number().int().min(0).default(0),
  pageSize: z.number().int().min(5).max(100).default(20),
  sort: z
    .union([
      z.object({
        field: z.string(),
        direction: z.enum(['asc', 'desc']),
      }),
      z.null(),
    ])
    .default(null),
});

export const storedPaginationSchema = z.object({
  contacts: paginationStateSchema.optional(),
  companies: paginationStateSchema.optional(),
});

export const getInitialPaginationState = () => {
  try {
    const stored = localStorage.getItem('paginationState');
    if (stored) {
      const parsed = storedPaginationSchema.safeParse(JSON.parse(stored));
      if (parsed.success) {
        return {
          contacts: {
            ...defaultPaginationState.contacts,
            ...parsed.data.contacts,
          },
          companies: {
            ...defaultPaginationState.companies,
            ...parsed.data.companies,
          },
        };
      }
    }
  } catch {
    // localStorage may be unavailable or corrupted
  }
  return defaultPaginationState;
};

export const createPaginationSlice: UISliceCreator<PaginationSlice> = (
  set
) => ({
  paginationState: getInitialPaginationState(),

  setPaginationFor: (table, paginationUpdate) => {
    set(
      (state) => {
        const newPaginationState = {
          contacts:
            table === 'contacts'
              ? paginationUpdate
              : state.paginationState.contacts,
          companies:
            table === 'companies'
              ? paginationUpdate
              : state.paginationState.companies,
        };
        try {
          localStorage.setItem(
            'paginationState',
            JSON.stringify(newPaginationState)
          );
        } catch {
          // localStorage may be unavailable
        }
        return { paginationState: newPaginationState };
      },
      false,
      'setPaginationFor'
    );
  },

  resetPaginationFor: (table) => {
    set(
      (state) => {
        const current =
          table === 'contacts'
            ? state.paginationState.contacts
            : state.paginationState.companies;
        const reset = {
          pageIndex: 0,
          pageSize: current.pageSize,
          sort: null as PaginationSort,
        };
        const newPaginationState = {
          contacts:
            table === 'contacts' ? reset : state.paginationState.contacts,
          companies:
            table === 'companies' ? reset : state.paginationState.companies,
        };
        try {
          localStorage.setItem(
            'paginationState',
            JSON.stringify(newPaginationState)
          );
        } catch {
          // localStorage may be unavailable
        }
        return { paginationState: newPaginationState };
      },
      false,
      'resetPaginationFor'
    );
  },
});
