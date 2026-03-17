// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  useUIStore,
  storedPaginationSchema,
} from '../../../src/renderer/src/stores/uiStore';

describe('uiStore - pagination', () => {
  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({
      paginationState: {
        contacts: { pageIndex: 0, pageSize: 20, sort: null },
        companies: { pageIndex: 0, pageSize: 20, sort: null },
      },
    });
  });

  afterEach(() => {
    localStorage.clear();
  });

  describe('setPaginationFor', () => {
    it('should update contacts pagination state', () => {
      useUIStore.getState().setPaginationFor('contacts', {
        pageIndex: 5,
        pageSize: 50,
        sort: { field: 'created_at', direction: 'desc' },
      });
      const state = useUIStore.getState().paginationState.contacts;
      expect(state.pageIndex).toBe(5);
      expect(state.pageSize).toBe(50);
      expect(state.sort).toEqual({ field: 'created_at', direction: 'desc' });
    });

    it('should update companies pagination state independently', () => {
      useUIStore.getState().setPaginationFor('contacts', {
        pageIndex: 3,
        pageSize: 20,
        sort: null,
      });
      useUIStore.getState().setPaginationFor('companies', {
        pageIndex: 7,
        pageSize: 100,
        sort: { field: 'name', direction: 'asc' },
      });
      expect(useUIStore.getState().paginationState.contacts.pageIndex).toBe(3);
      expect(useUIStore.getState().paginationState.companies.pageIndex).toBe(7);
    });

    it('should persist to localStorage', () => {
      useUIStore.getState().setPaginationFor('contacts', {
        pageIndex: 2,
        pageSize: 50,
        sort: null,
      });
      const stored = JSON.parse(
        localStorage.getItem('paginationState') || '{}'
      );
      expect(stored.contacts.pageIndex).toBe(2);
      expect(stored.contacts.pageSize).toBe(50);
    });
  });

  describe('resetPaginationFor', () => {
    it('should reset pageIndex and sort but keep pageSize', () => {
      useUIStore.getState().setPaginationFor('contacts', {
        pageIndex: 5,
        pageSize: 50,
        sort: { field: 'name', direction: 'asc' },
      });
      useUIStore.getState().resetPaginationFor('contacts');
      const state = useUIStore.getState().paginationState.contacts;
      expect(state.pageIndex).toBe(0);
      expect(state.sort).toBeNull();
      expect(state.pageSize).toBe(50);
    });
  });

  describe('switchToClassic resets pagination', () => {
    it('should reset pageIndex for contacts when lastClassicRoute is /contacts', () => {
      useUIStore.setState({ lastClassicRoute: '/contacts' });
      useUIStore.getState().setPaginationFor('contacts', {
        pageIndex: 5,
        pageSize: 20,
        sort: { field: 'name', direction: 'asc' },
      });
      useUIStore.getState().switchToClassic();
      const state = useUIStore.getState().paginationState.contacts;
      expect(state.pageIndex).toBe(0);
    });

    it('should reset pageIndex for companies when lastClassicRoute is /companies', () => {
      useUIStore.setState({ lastClassicRoute: '/companies' });
      useUIStore.getState().setPaginationFor('companies', {
        pageIndex: 3,
        pageSize: 20,
        sort: { field: 'name', direction: 'asc' },
      });
      useUIStore.getState().switchToClassic();
      expect(useUIStore.getState().paginationState.companies.pageIndex).toBe(0);
    });

    it('should reset both when lastClassicRoute is unknown', () => {
      useUIStore.setState({ lastClassicRoute: '/dashboard' });
      useUIStore.getState().setPaginationFor('contacts', {
        pageIndex: 3,
        pageSize: 20,
        sort: null,
      });
      useUIStore.getState().setPaginationFor('companies', {
        pageIndex: 5,
        pageSize: 20,
        sort: null,
      });
      useUIStore.getState().switchToClassic();
      expect(useUIStore.getState().paginationState.contacts.pageIndex).toBe(0);
      expect(useUIStore.getState().paginationState.companies.pageIndex).toBe(0);
    });

    it('should preserve sort state when switching from graph to classic', () => {
      useUIStore.setState({ lastClassicRoute: '/contacts' });
      useUIStore.getState().setPaginationFor('contacts', {
        pageIndex: 3,
        pageSize: 20,
        sort: { field: 'last_name', direction: 'asc' },
      });
      useUIStore.getState().switchToClassic();
      const after = useUIStore.getState().paginationState.contacts;
      expect(after.sort).toEqual({ field: 'last_name', direction: 'asc' });
      expect(after.pageIndex).toBe(0);
    });
  });

  describe('storedPaginationSchema - Zod validation', () => {
    it('should reject corrupted JSON (JSON.parse throws, schema never called)', () => {
      let threw = false;
      try {
        JSON.parse('not-valid-json{{{');
      } catch {
        threw = true;
      }
      expect(threw).toBe(true);
    });

    it('should reject when pageIndex is a string (invalid type)', () => {
      const result = storedPaginationSchema.safeParse({
        contacts: { pageIndex: 'bad', pageSize: 20, sort: null },
      });
      expect(result.success).toBe(false);
    });

    it('should reject when pageSize is too large (99999)', () => {
      const result = storedPaginationSchema.safeParse({
        contacts: { pageIndex: 0, pageSize: 99999, sort: null },
      });
      expect(result.success).toBe(false);
    });

    it('should reject when pageSize is negative (-5)', () => {
      const result = storedPaginationSchema.safeParse({
        contacts: { pageIndex: 0, pageSize: -5, sort: null },
      });
      expect(result.success).toBe(false);
    });

    it('should accept valid pagination state', () => {
      const result = storedPaginationSchema.safeParse({
        contacts: {
          pageIndex: 2,
          pageSize: 50,
          sort: { field: 'name', direction: 'asc' },
        },
        companies: { pageIndex: 0, pageSize: 20, sort: null },
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data.contacts?.pageIndex).toBe(2);
        expect(result.data.contacts?.pageSize).toBe(50);
        expect(result.data.contacts?.sort).toEqual({
          field: 'name',
          direction: 'asc',
        });
      }
    });
  });
});
