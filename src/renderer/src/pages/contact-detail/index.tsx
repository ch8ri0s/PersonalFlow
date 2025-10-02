/**
 * Contact Detail Page - Refactored version
 * Main container for viewing and editing contact details
 */

import React, { useContext } from 'react';
import { useParams } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';

// Hooks and logic
import { useContactDetailLogic } from './useContactDetailLogic';
import { SidebarContext } from '../../App';

// Components
import { LoadingSpinner } from '../../components/LoadingSpinner';
import { ErrorMessage } from '../../components/ErrorMessage';

// Separate component files
import { ContactDetailModals } from './ContactDetailModals';
import { ContactDetailContent } from './ContactDetailContent';

interface ContactDetailProps {
  setSelectedData?: (data: any) => void;
}

// Loading component
const ContactDetailLoading = () => (
  <div className="flex h-full items-center justify-center">
    <LoadingSpinner />
  </div>
);

// Error component
const ContactDetailError = ({ error }: { error?: any }) => (
  <div className="flex h-full items-center justify-center">
    <ErrorMessage message={error?.message || 'Contact not found'} />
  </div>
);

/**
 * Contact Detail Page Component
 * Reduced from 591 lines to ~150 lines
 * Business logic extracted to useContactDetailLogic hook
 */
export const ContactDetailPage: React.FC<ContactDetailProps> = () => {
  const { id } = useParams<{ id: string }>();
  const { detailsSidebarOpen } = useContext(SidebarContext);

  const {
    contact,
    isLoading,
    error,
    notes,
    currentContactIndex,
    allContacts,
    activeTab,
    isEditModalOpen,
    isLinkedInModalOpen,
    loadingEnhancement,
    deleteModal,
    setActiveTab,
    setIsEditModalOpen,
    setIsLinkedInModalOpen,
    handleEnhancement,
    handleNavigateContact,
    refetchContact,
    openDeleteModal,
    closeDeleteModal,
    confirmDelete,
  } = useContactDetailLogic(id);

  // Loading state
  if (isLoading) {
    return <ContactDetailLoading />;
  }

  // Error state
  if (error || !contact) {
    return <ContactDetailError error={error} />;
  }

  const hasNavigationControls = allContacts && allContacts.length > 1;

  return (
    <div className="flex h-full">
      <ContactDetailContent
        contact={contact}
        currentContactIndex={currentContactIndex}
        allContacts={allContacts}
        activeTab={activeTab}
        notes={notes}
        loadingEnhancement={loadingEnhancement}
        hasNavigationControls={hasNavigationControls}
        detailsSidebarOpen={detailsSidebarOpen}
        isLinkedInModalOpen={isLinkedInModalOpen}
        setActiveTab={setActiveTab}
        setIsEditModalOpen={setIsEditModalOpen}
        setIsLinkedInModalOpen={setIsLinkedInModalOpen}
        handleNavigateContact={handleNavigateContact}
        handleEnhancement={handleEnhancement}
        openDeleteModal={openDeleteModal}
        refetchContact={refetchContact}
      />

      <ContactDetailModals
        contact={contact}
        isEditModalOpen={isEditModalOpen}
        setIsEditModalOpen={setIsEditModalOpen}
        deleteModal={deleteModal}
        closeDeleteModal={closeDeleteModal}
        confirmDelete={confirmDelete}
        refetchContact={refetchContact}
      />

      <Toaster position="bottom-right" />
    </div>
  );
};

export default ContactDetailPage;
