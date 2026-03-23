// SPDX-License-Identifier: EUPL-1.2
/**
 * Pagination Hook
 * Handles pagination logic with page size, navigation, and data slicing
 *
 * @example
 * const ContactList = ({ contacts }: { contacts: Contact[] }) => {
 *   const {
 *     currentPage,
 *     pageSize,
 *     totalPages,
 *     paginatedData,
 *     goToPage,
 *     nextPage,
 *     previousPage,
 *     canGoNext,
 *     canGoPrevious,
 *     setPageSize
 *   } = usePagination(contacts, { initialPageSize: 20 })
 *
 *   return (
 *     <div>
 *       {paginatedData.map(contact => <ContactCard key={contact.id} contact={contact} />)}
 *       <div>
 *         <button onClick={previousPage} disabled={!canGoPrevious}>Previous</button>
 *         <span>Page {currentPage} of {totalPages}</span>
 *         <button onClick={nextPage} disabled={!canGoNext}>Next</button>
 *       </div>
 *     </div>
 *   )
 * }
 */

import { useState, useMemo, useCallback } from 'react';

export interface UsePaginationOptions {
  initialPage?: number;
  initialPageSize?: number;
}

export interface UsePaginationReturn<T> {
  currentPage: number;
  pageSize: number;
  totalPages: number;
  totalItems: number;
  paginatedData: T[];
  goToPage: (page: number) => void;
  nextPage: () => void;
  previousPage: () => void;
  canGoNext: boolean;
  canGoPrevious: boolean;
  setPageSize: (size: number) => void;
  reset: () => void;
}

export function usePagination<T>(
  data: T[],
  options: UsePaginationOptions = {}
): UsePaginationReturn<T> {
  const { initialPage = 1, initialPageSize = 10 } = options;

  const [currentPage, setCurrentPage] = useState(initialPage);
  const [pageSize, setPageSize] = useState(initialPageSize);

  const totalItems = data.length;
  const totalPages = Math.ceil(totalItems / pageSize);

  const paginatedData = useMemo(() => {
    const startIndex = (currentPage - 1) * pageSize;
    const endIndex = startIndex + pageSize;
    return data.slice(startIndex, endIndex);
  }, [data, currentPage, pageSize]);

  const goToPage = useCallback(
    (page: number) => {
      const pageNumber = Math.max(1, Math.min(page, totalPages));
      setCurrentPage(pageNumber);
    },
    [totalPages]
  );

  const nextPage = useCallback(() => {
    goToPage(currentPage + 1);
  }, [currentPage, goToPage]);

  const previousPage = useCallback(() => {
    goToPage(currentPage - 1);
  }, [currentPage, goToPage]);

  const canGoNext = currentPage < totalPages;
  const canGoPrevious = currentPage > 1;

  const handleSetPageSize = useCallback((size: number) => {
    setPageSize(size);
    setCurrentPage(1);
  }, []);

  const reset = useCallback(() => {
    setCurrentPage(initialPage);
    setPageSize(initialPageSize);
  }, [initialPage, initialPageSize]);

  return {
    currentPage,
    pageSize,
    totalPages,
    totalItems,
    paginatedData,
    goToPage,
    nextPage,
    previousPage,
    canGoNext,
    canGoPrevious,
    setPageSize: handleSetPageSize,
    reset,
  };
}

export default usePagination;
