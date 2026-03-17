// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { useUIStore } from '../../../src/renderer/src/stores/uiStore';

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
    it('should reset contacts pagination when lastClassicRoute is /contacts', () => {
      useUIStore.setState({ lastClassicRoute: '/contacts' });
      useUIStore.getState().setPaginationFor('contacts', {
        pageIndex: 5,
        pageSize: 20,
        sort: { field: 'name', direction: 'asc' },
      });
      useUIStore.getState().switchToClassic();
      const state = useUIStore.getState().paginationState.contacts;
      expect(state.pageIndex).toBe(0);
      expect(state.sort).toBeNull();
    });

    it('should reset companies pagination when lastClassicRoute is /companies', () => {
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
      useUIStore
        .getState()
        .setPaginationFor('contacts', {
          pageIndex: 3,
          pageSize: 20,
          sort: null,
        });
      useUIStore
        .getState()
        .setPaginationFor('companies', {
          pageIndex: 5,
          pageSize: 20,
          sort: null,
        });
      useUIStore.getState().switchToClassic();
      expect(useUIStore.getState().paginationState.contacts.pageIndex).toBe(0);
      expect(useUIStore.getState().paginationState.companies.pageIndex).toBe(0);
    });
  });
});
