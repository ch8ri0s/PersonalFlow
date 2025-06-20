// src/renderer/src/components/EditContactWrapper.tsx
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Contact } from '../types/index';
import { EditContactForm } from './EditContactForm';
import { LoadingSpinner } from './LoadingSpinner';
import { ErrorMessage } from './ErrorMessage';
import { EditContactModal as OriginalEditContactModal } from './EditContactModal';

interface EditContactWrapperProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => void;
  contact: Contact | null;
}

export const EditContactModal: React.FC<EditContactWrapperProps> = ({
  isOpen,
  onClose,
  onSubmit,
  contact
}) => {
  // Convert between the different props interfaces
  const handleSubmit = async (data: any) => {
    await onSubmit(data);
  };

  return (
    <OriginalEditContactModal
      open={isOpen}
      onOpenChange={(open: boolean) => {
        if (!open) onClose();
      }}
      onSubmit={handleSubmit}
      contact={contact}
    />
  );
};

export const EditContactWrapper: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [contact, setContact] = useState<Contact | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchContact = async () => {
      if (!id) return;
      try {
        setLoading(true);
        const result = await (window.api as any).invoke('contact:getById', id);
        setContact(result);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An unknown error occurred');
      } finally {
        setLoading(false);
      }
    };

    fetchContact();
  }, [id]);

  const handleSave = async (updatedContact: Contact) => {
    if (!id) return;
    try {
      await (window.api as any).invoke('contact:update', id, updatedContact);
      navigate(`/contacts/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An unknown error occurred');
    }
  };

  if (loading) return <LoadingSpinner />;
  if (error) return <ErrorMessage message={error} />;
  if (!contact) return <ErrorMessage message="Contact not found" />;

  return <EditContactForm contact={contact} onSave={handleSave} onCancel={() => navigate(`/contacts/${id}`)} />;
};
