// SPDX-License-Identifier: EUPL-1.2
/**
 * Company Detail View Component
 * Tab-based detail view with Information, Contacts, and Notes tabs
 */

import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useEntityNavigation } from '../../hooks';
import { CompanyDetailSkeleton } from '../ui/CompanyDetailSkeleton';
import { CompanyNotFoundState } from './CompanyNotFoundState';
import type { NoteData } from './AddNoteDialog';
import { CompanyDetailViewHeader } from './CompanyDetailViewHeader';
import { CompanyDetailTabs } from './CompanyDetailTabs';
import { CompanyDetailDialogs } from './CompanyDetailDialogs';
import type { Company } from '../../types/domain/company';
import type { Note } from '../../types/entities';
import type { ContactWithEmployment } from '../../hooks/domain/useCompanyDetail';

interface CompanyDetailViewProps {
  company: Company | null;
  setCompany: React.Dispatch<React.SetStateAction<Company | null>>;
  contacts: ContactWithEmployment[];
  currentContacts: ContactWithEmployment[];
  formerContacts: ContactWithEmployment[];
  totalCurrent: number;
  totalFormer: number;
  notes: Note[];
  isLoading: boolean;
  isLoadingNotes: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
  onAddContact?: () => void;
  onContactClick?: (contactId: string) => void;
  onNotesRefresh?: () => void;
}

export const CompanyDetailView: React.FC<CompanyDetailViewProps> = ({
  company,
  setCompany,
  contacts,
  currentContacts,
  formerContacts,
  totalCurrent,
  totalFormer,
  notes,
  isLoading,
  isLoadingNotes,
  onEdit,
  onDelete,
  onAddContact,
  onContactClick,
  onNotesRefresh,
}) => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('information');
  const [isNoteDialogOpen, setIsNoteDialogOpen] = useState(false);
  const [editingNote, setEditingNote] = useState<NoteData | null>(null);
  const [isAddTagDialogOpen, setIsAddTagDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const {
    navigateToPrevious,
    navigateToNext,
    hasPrevious,
    hasNext,
    currentPosition,
    totalItems,
  } = useEntityNavigation({
    entityType: 'Company',
    currentEntityId: company?.id,
    basePath: '/companies',
  });

  const handleBack = () => {
    navigate('/companies');
  };

  const handleEdit = () => {
    if (onEdit) {
      onEdit();
    }
  };

  const handleDeleteConfirm = () => {
    if (onDelete) {
      onDelete();
    }
    setDeleteDialogOpen(false);
  };

  const handleAddContact = () => {
    if (onAddContact) {
      onAddContact();
    } else if (company) {
      navigate(`/contacts/new?companyId=${company.id}`);
    }
  };

  const handleContactClick = (contactId: string) => {
    if (onContactClick) {
      onContactClick(contactId);
    } else {
      navigate(`/contacts/${contactId}`);
    }
  };

  const handleAddNote = () => {
    setEditingNote(null);
    setIsNoteDialogOpen(true);
  };

  const handleEditNote = (note: NoteData) => {
    setEditingNote(note);
    setIsNoteDialogOpen(true);
  };

  const handleNoteRefresh = () => {
    if (onNotesRefresh) {
      onNotesRefresh();
    }
  };

  const handleAddTag = () => {
    setIsAddTagDialogOpen(true);
  };

  if (isLoading) {
    return <CompanyDetailSkeleton />;
  }

  if (!company) {
    return <CompanyNotFoundState onBack={handleBack} />;
  }

  return (
    <div className="flex flex-col h-full" data-testid="company-detail-page">
      <CompanyDetailViewHeader
        company={company}
        setCompany={setCompany}
        isAddTagDialogOpen={isAddTagDialogOpen}
        setIsAddTagDialogOpen={setIsAddTagDialogOpen}
        onBack={handleBack}
        onAddNote={handleAddNote}
        onEdit={handleEdit}
        onRequestDelete={() => setDeleteDialogOpen(true)}
        onAddTag={handleAddTag}
        navigateToPrevious={navigateToPrevious}
        navigateToNext={navigateToNext}
        hasPrevious={hasPrevious}
        hasNext={hasNext}
        currentPosition={currentPosition}
        totalItems={totalItems}
      />

      <CompanyDetailTabs
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        company={company}
        setCompany={setCompany}
        contacts={contacts}
        currentContacts={currentContacts}
        formerContacts={formerContacts}
        totalCurrent={totalCurrent}
        totalFormer={totalFormer}
        notes={notes}
        isLoadingNotes={isLoadingNotes}
        onAddContact={handleAddContact}
        onContactClick={handleContactClick}
        onAddNote={handleAddNote}
        onEditNote={handleEditNote}
        onNoteDeleted={handleNoteRefresh}
      />

      <CompanyDetailDialogs
        company={company}
        isNoteDialogOpen={isNoteDialogOpen}
        setIsNoteDialogOpen={setIsNoteDialogOpen}
        editingNote={editingNote}
        onNoteRefresh={handleNoteRefresh}
        deleteDialogOpen={deleteDialogOpen}
        setDeleteDialogOpen={setDeleteDialogOpen}
        onDeleteConfirm={handleDeleteConfirm}
      />
    </div>
  );
};
