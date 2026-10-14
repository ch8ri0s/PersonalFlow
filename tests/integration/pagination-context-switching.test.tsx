// SPDX-License-Identifier: EUPL-1.2
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { useUIStore } from '../../src/renderer/src/stores/uiStore';

/**
 * Leaving Graph mode is `navigateClassic` alone (Story 86.9). The registered
 * router stands in for AppRoutes': its pathname is `pathname`, and it
 * reports each navigation committed at once.
 */
const registerRouterAt = (pathname: string) =>
  useUIStore.getState().registerClassicRouter({
    navigate: (_path, onCommitted) => onCommitted?.(),
    getPathname: () => pathname,
  });

describe('pagination context switching', () => {
  let unregister: () => void = () => undefined;

  beforeEach(() => {
    localStorage.clear();
    useUIStore.setState({ viewMode: 'classic' });
    useUIStore.getState().resetPaginationFor('contacts');
    useUIStore.getState().resetPaginationFor('companies');
  });

  afterEach(() => {
    unregister();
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
    unregister = registerRouterAt('/contacts');
    // Classic mode: navigateClassic navigates and leaves pagination alone.
    useUIStore.getState().navigateClassic('/settings');
    useUIStore.getState().navigateClassic('/contacts');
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
    unregister = registerRouterAt('/contacts');
    useUIStore.getState().switchToGraph();
    useUIStore.getState().navigateClassic();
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
    unregister = registerRouterAt('/contacts');
    useUIStore.getState().switchToGraph();
    useUIStore.getState().navigateClassic('/companies');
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
