/**
 * Contact Delete Modal Component
 * Handles contact deletion with confirmation
 */

import React from 'react';
import { useTranslation } from 'react-i18next';
import ConfirmationModal from '../../ui/ConfirmationModal';

interface ContactDeleteModalProps {
  isOpen: boolean;
  contactName: string;
  isDeleting: boolean;
  hasRelatedData: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export const ContactDeleteModal: React.FC<ContactDeleteModalProps> = ({
  isOpen,
  contactName,
  isDeleting,
  hasRelatedData,
  onClose,
  onConfirm,
}) => {
  const { t } = useTranslation();

  if (!isOpen) {
    return null;
  }

  const getDeleteMessage = () => {
    if (hasRelatedData) {
      return (
        <>
          {t('contacts.deleteModalMessage', { name: contactName })}
          <span className="block text-sm text-orange-600 dark:text-orange-400 mt-2">
            ⚠️ {t('contacts.deleteModalWithRelated')}
          </span>
        </>
      );
    }

    return <>{t('contacts.deleteModalMessage', { name: contactName })}</>;
  };

  return (
    <ConfirmationModal
      isOpen={isOpen}
      title={t('contacts.deleteModalTitle')}
      message={getDeleteMessage()}
      confirmText={t('contacts.deleteModalConfirm')}
      cancelText={t('common.cancel')}
      onConfirm={onConfirm}
      onClose={onClose}
      variant="danger"
      isLoading={isDeleting}
      loadingText={t('contacts.deleting')}
    />
  );
};

export default ContactDeleteModal;
