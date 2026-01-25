// Export the main component
export { default as ContactTable } from '../ContactTable';

// Export hooks for external use
export { useContactTableState } from './hooks/useContactTableState';
export { useContactTableFilters } from './hooks/useContactTableFilters';
export { useContactTableActions } from './hooks/useContactTableActions';

// Export sub-components if needed externally
export { ContactTableRow } from './components/ContactTableRow';
export { ContactTableActions } from './components/ContactTableActions';

// Re-export shared EditableCell for backwards compatibility
// Prefer importing from '../shared/EditableCell' directly for new code
export { EditableCell } from '../shared/EditableCell';
