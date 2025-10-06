/* eslint-disable max-lines-per-function */
/**
 * useContactDetailLogic - Business logic hook for Contact Detail page
 * Manages contact detail state and operations
 */

import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import type {
  Contact,
  Note,
  AnyEnhancementResult,
  Relationship,
} from '../../types/contacts';
import {
  useContact,
  useContacts,
  useUnifiedMutation,
} from '../../hooks/useUnifiedData';
import { LinkedInEnhancementService } from '../../services/LinkedInEnhancementService';
import { logger } from '../../utils/logger';

export type TabType = 'details' | 'notes' | 'enrichment';

interface DeleteModalState {
  isOpen: boolean;
  contact: Contact | null;
  contactName: string;
  isDeleting: boolean;
  hasRelatedData: boolean;
}

export interface UseContactDetailLogicReturn {
  // Contact data
  contact: Contact | null;
  isLoading: boolean;
  error: any;
  notes: Note[];
  relationships: Relationship[];
  enhancementResults: AnyEnhancementResult[];

  // Navigation
  currentContactIndex: number;
  allContacts: Contact[];

  // UI State
  activeTab: TabType;
  isEditModalOpen: boolean;
  isLinkedInModalOpen: boolean;
  loadingEnhancement: boolean;
  showInlineEnhancement: boolean;
  deleteModal: DeleteModalState;

  // Handlers
  setActiveTab: (tab: TabType) => void;
  setIsEditModalOpen: (open: boolean) => void;
  setIsLinkedInModalOpen: (open: boolean) => void;
  setShowInlineEnhancement: (show: boolean) => void;
  handleUpdateContact: (updates: Partial<Contact>) => Promise<void>;
  handleDeleteContact: () => Promise<void>;
  handleAddNote: (note: Omit<Note, 'id' | 'timestamp'>) => Promise<void>;
  handleDeleteNote: (noteId: string) => Promise<void>;
  handleEnhancement: () => Promise<void>;
  handleNavigateContact: (direction: 'prev' | 'next') => void;
  refetchContact: () => void;

  // Delete modal handlers
  openDeleteModal: () => void;
  closeDeleteModal: () => void;
  confirmDelete: () => Promise<void>;
}

export function useContactDetailLogic(
  contactId: string | undefined
): UseContactDetailLogicReturn {
  const navigate = useNavigate();

  // Data fetching
  const {
    data: contact,
    loading: isLoading,
    error,
    refetch: refetchContact,
  } = useContact(contactId || '', ['phones', 'emails']);
  const { data: allContacts = [] } = useContacts();
  const { mutate: updateContactMutation } = useUnifiedMutation();
  const { mutate: deleteContactMutation } = useUnifiedMutation();

  // Local state
  const [notes, setNotes] = useState<Note[]>([]);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isLinkedInModalOpen, setIsLinkedInModalOpen] = useState(false);
  const [currentContactIndex, setCurrentContactIndex] = useState(-1);
  const [loadingEnhancement, setLoadingEnhancement] = useState(false);
  const [activeTab, setActiveTab] = useState<TabType>('details');
  const [enhancementResults, setEnhancementResults] = useState<
    AnyEnhancementResult[]
  >([]);
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  const [showInlineEnhancement, setShowInlineEnhancement] = useState(false);
  const [deleteModal, setDeleteModal] = useState<DeleteModalState>({
    isOpen: false,
    contact: null,
    contactName: '',
    isDeleting: false,
    hasRelatedData: false,
  });

  // Update current contact index when contacts change
  useEffect(() => {
    if (contact && allContacts.length > 0) {
      const index = allContacts.findIndex((c: Contact) => c.id === contact.id);
      setCurrentContactIndex(index);
    }
  }, [contact, allContacts]);

  // Load notes and relationships
  useEffect(() => {
    if (contact?.id) {
      loadContactNotes(contact.id);
      loadContactRelationships(contact.id);
    }
  }, [contact?.id]);

  const loadContactNotes = async (contactId: string) => {
    try {
      const response = await window.kg.invoke('contact:getNotes', {
        contactId,
      });
      if (response.success && response.data) {
        setNotes(response.data);
      }
    } catch (error) {
      logger.error('Failed to load notes:', error as Record<string, any>);
    }
  };

  const loadContactRelationships = async (contactId: string) => {
    try {
      const response = await window.kg.invoke('contact:getRelationships', {
        contactId,
      });
      if (response.success && response.data) {
        setRelationships(response.data);
      }
    } catch (error) {
      logger.error(
        'Failed to load relationships:',
        error as Record<string, any>
      );
    }
  };

  const handleUpdateContact = useCallback(
    async (updates: Partial<Contact>) => {
      if (!contact) return;

      try {
        await updateContactMutation({
          entityType: 'contact',
          operation: 'update',
          id: contact.id,
          data: updates,
        });

        toast.success('Contact updated successfully');
        setIsEditModalOpen(false);
        await refetchContact();
      } catch (error) {
        logger.error('Failed to update contact:', error as Record<string, any>);

        toast.error('Failed to update contact');
      }
    },
    [contact, updateContactMutation, refetchContact]
  );

  const handleDeleteContact = useCallback(async () => {
    if (!contact) return;

    setDeleteModal((prev) => ({ ...prev, isDeleting: true }));

    try {
      await deleteContactMutation({
        entityType: 'contact',
        operation: 'delete',
        id: contact.id,
      });

      toast.success('Contact deleted successfully');
      navigate('/contacts');
    } catch (error) {
      logger.error('Failed to delete contact:', error as Record<string, any>);
      toast.error('Failed to delete contact');
      setDeleteModal((prev) => ({ ...prev, isDeleting: false }));
    }
  }, [contact, deleteContactMutation, navigate]);

  const handleAddNote = useCallback(
    async (note: Omit<Note, 'id' | 'timestamp'>) => {
      if (!contact) return;

      try {
        const response = await window.kg.invoke('contact:addNote', {
          contactId: contact.id,
          ...note,
        });

        if (response.success) {
          toast.success('Note added successfully');
          await loadContactNotes(contact.id);
        }
      } catch (error) {
        logger.error('Failed to add note:', error as Record<string, any>);

        toast.error('Failed to add note');
      }
    },
    [contact]
  );

  const handleDeleteNote = useCallback(
    async (noteId: string) => {
      try {
        const response = await window.kg.invoke('contact:deleteNote', {
          noteId,
        });

        if (response.success && contact) {
          toast.success('Note deleted successfully');
          await loadContactNotes(contact.id);
        }
      } catch (error) {
        logger.error('Failed to delete note:', error as Record<string, any>);

        toast.error('Failed to delete note');
      }
    },
    [contact]
  );

  const handleEnhancement = useCallback(async () => {
    if (!contact) return;

    setLoadingEnhancement(true);

    try {
      const result = await LinkedInEnhancementService.enhanceContact(contact);

      if (result) {
        setEnhancementResults((prev) => [...prev, result]);
        toast.success('Enhancement completed successfully');
      }
    } catch (error) {
      logger.error('Enhancement failed:', error as Record<string, any>);
      toast.error('Enhancement failed');
    } finally {
      setLoadingEnhancement(false);
    }
  }, [contact]);

  const handleNavigateContact = useCallback(
    (direction: 'prev' | 'next') => {
      if (currentContactIndex === -1 || allContacts.length === 0) return;

      let newIndex = currentContactIndex;

      if (direction === 'prev' && currentContactIndex > 0) {
        newIndex = currentContactIndex - 1;
      } else if (
        direction === 'next' &&
        currentContactIndex < allContacts.length - 1
      ) {
        newIndex = currentContactIndex + 1;
      }

      if (newIndex !== currentContactIndex) {
        const newContact = allContacts[newIndex];
        navigate(`/contacts/${newContact.id}`);
      }
    },
    [currentContactIndex, allContacts, navigate]
  );

  // Delete modal handlers
  const openDeleteModal = useCallback(() => {
    if (contact) {
      setDeleteModal({
        isOpen: true,
        contact,
        contactName:
          `${contact.firstName} ${contact.lastName}`.trim() || 'This contact',
        isDeleting: false,
        hasRelatedData: notes.length > 0 || relationships.length > 0,
      });
    }
  }, [contact, notes.length, relationships.length]);

  const closeDeleteModal = useCallback(() => {
    setDeleteModal((prev) => ({ ...prev, isOpen: false }));
  }, []);

  const confirmDelete = useCallback(async () => {
    await handleDeleteContact();
  }, [handleDeleteContact]);

  return {
    // Contact data
    contact,
    isLoading,
    error,
    notes,
    relationships,
    enhancementResults,

    // Navigation
    currentContactIndex,
    allContacts,

    // UI State
    activeTab,
    isEditModalOpen,
    isLinkedInModalOpen,
    loadingEnhancement,
    showInlineEnhancement,
    deleteModal,

    // Handlers
    setActiveTab,
    setIsEditModalOpen,
    setIsLinkedInModalOpen,
    setShowInlineEnhancement,
    handleUpdateContact,
    handleDeleteContact,
    handleAddNote,
    handleDeleteNote,
    handleEnhancement,
    handleNavigateContact,
    refetchContact,

    // Delete modal handlers
    openDeleteModal,
    closeDeleteModal,
    confirmDelete,
  };
}
