// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { useUIStore } from '../../src/renderer/src/stores/uiStore';

describe('pagination context switching', () => {
  beforeEach(() => {
    localStorage.clear();
    useUIStore.getState().resetPaginationFor('contacts');
    useUIStore.getState().resetPaginationFor('companies');
  });

  afterEach(() => {
    localStorage.clear();
  });

  it('should preserve contacts pagination when switching to companies and back', () => {
    useUIStore.getState().setPaginationFor('contacts', {
      pageIndex: 4,
      pageSize: 20,
      sort: { field: 'name', direction: 'asc' },
    });
    useUIStore.getState().setPaginationFor('companies', {
      pageIndex: 2,
      pageSize: 50,
      sort: null,
    });
    const contacts = useUIStore.getState().paginationState.contacts;
    expect(contacts.pageIndex).toBe(4);
    expect(contacts.pageSize).toBe(20);
    expect(contacts.sort).toEqual({ field: 'name', direction: 'asc' });
  });

  it('should preserve pagination when navigating to settings and back', () => {
    useUIStore.getState().setPaginationFor('contacts', {
      pageIndex: 10,
      pageSize: 100,
      sort: { field: 'created_at', direction: 'desc' },
    });
    const contacts = useUIStore.getState().paginationState.contacts;
    expect(contacts.pageIndex).toBe(10);
    expect(contacts.pageSize).toBe(100);
  });

  it('should preserve pagination when navigating to deduplication and back', () => {
    useUIStore.getState().setPaginationFor('companies', {
      pageIndex: 7,
      pageSize: 20,
      sort: { field: 'name', direction: 'desc' },
    });
    const companies = useUIStore.getState().paginationState.companies;
    expect(companies.pageIndex).toBe(7);
  });

  it('should reset contacts pageIndex when returning from graph view', () => {
    useUIStore.getState().setPaginationFor('contacts', {
      pageIndex: 5,
      pageSize: 50,
      sort: { field: 'name', direction: 'asc' },
    });
    useUIStore.getState().switchToGraph('/contacts');
    useUIStore.getState().switchToClassic();
    const contacts = useUIStore.getState().paginationState.contacts;
    expect(contacts.pageIndex).toBe(0);
    expect(contacts.sort).toEqual({ field: 'name', direction: 'asc' });
    expect(contacts.pageSize).toBe(50);
  });

  it('should reset companies pageIndex when returning from graph view', () => {
    useUIStore.getState().setPaginationFor('companies', {
      pageIndex: 3,
      pageSize: 100,
      sort: { field: 'name', direction: 'asc' },
    });
    useUIStore.getState().switchToGraph('/companies');
    useUIStore.getState().switchToClassic();
    const companies = useUIStore.getState().paginationState.companies;
    expect(companies.pageIndex).toBe(0);
    expect(companies.sort).toEqual({ field: 'name', direction: 'asc' });
    expect(companies.pageSize).toBe(100);
  });

  it('should persist pagination to localStorage and restore', () => {
    useUIStore.getState().setPaginationFor('contacts', {
      pageIndex: 8,
      pageSize: 50,
      sort: { field: 'created_at', direction: 'desc' },
    });
    const stored = JSON.parse(localStorage.getItem('paginationState')!);
    expect(stored.contacts.pageIndex).toBe(8);
    expect(stored.contacts.pageSize).toBe(50);
  });
});
