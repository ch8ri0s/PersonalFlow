import React, { useCallback } from 'react';
import {
  ContactModal,
  ContactSubmissionData,
} from '../../components/ContactModal';
import { Contact } from '../../types';
import { mapContactToModalData } from './helpers/contactDataMapper';
import type {
  StreamlinedContactData,
  WorkflowOptions,
} from '../../types/streamlinedContact';
import { dataService } from '../../services/UnifiedDataService';
import { logger } from '../../utils/logger';

interface ContactModalsProps {
  showAddModal: boolean;
  showEditModal: boolean;
  editingContact: Contact | null;
  submitting: boolean;
  onCloseModals: () => void;
  onCreateContact: (data: Partial<Contact>) => Promise<void>;
  onUpdateContact: (id: string, data: Partial<Contact>) => Promise<void>;
  refetch?: () => void;
}

export const ContactModals: React.FC<ContactModalsProps> = ({
  showAddModal,
  showEditModal,
  editingContact,
  submitting: _submitting,
  onCloseModals,
  onCreateContact: _onCreateContact,
  onUpdateContact: _onUpdateContact,
  refetch,
}) => {
  const handleEditSubmit = useCallback(
    async (_data: StreamlinedContactData, _options: WorkflowOptions) => {
      onCloseModals();
    },
    [onCloseModals]
  );

  // Use streamlined workflow to properly create Email/Phone entities and relations
  const handleCreateSubmit = useCallback(
    async (data: ContactSubmissionData) => {
      logger.debug('ContactModals: Creating contact via streamlined workflow', {
        hasEmails: data.streamlinedData.emails?.length ?? 0,
        hasPhones: data.streamlinedData.phones?.length ?? 0,
      });

      // Use the streamlined contact creation which creates Email/Phone entities
      // and their relations (has_email, has_phone) in the Knowledge Graph
      const result = await dataService.query({
        entityType: 'contact',
        operation: 'create',
        data: {
          streamlinedData: data.streamlinedData,
          workflowOptions: data.workflowOptions,
        },
      });

      if (!result.success) {
        logger.error('ContactModals: Failed to create contact', {
          error: result.error,
        });
        throw new Error(result.error || 'Failed to create contact');
      }

      logger.info('ContactModals: Contact created successfully', {
        contactId: result.data?.contactId,
      });

      // Refresh the contact list
      refetch?.();
      onCloseModals();
    },
    [onCloseModals, refetch]
  );

  return (
    <>
      {showAddModal && (
        <ContactModal
          mode="create"
          open={showAddModal}
          onOpenChange={(open) => !open && onCloseModals()}
          onSubmit={handleCreateSubmit}
          initialData={{}}
          initialStep={1}
        />
      )}
      {showEditModal && editingContact && (
        <ContactModal
          variant="form"
          mode="update"
          open={showEditModal}
          onOpenChange={(open) => !open && onCloseModals()}
          contactId={editingContact.id}
          displayMode="simple"
          initialData={mapContactToModalData(editingContact)}
          onSubmit={handleEditSubmit}
        />
      )}
    </>
  );
};
