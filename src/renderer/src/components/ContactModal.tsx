import React, { useState, useEffect, useRef } from 'react';
import { X, Plus, GripVertical, Trash2 } from 'lucide-react';
import { Contact } from '../types';
import { logger } from '../utils/logger';

interface ContactModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (data: Partial<Contact>) => Promise<void>;
  loading?: boolean;
  contact?: Contact | null; // null for add, Contact for edit
  title?: string;
}

interface ContactMethodItem {
  id: string;
  value: string;
}

const ContactModal: React.FC<ContactModalProps> = ({
  open,
  onOpenChange,
  onSubmit,
  loading = false,
  contact = null,
  title
}) => {
  const [form, setForm] = useState({
    first_name: '',
    last_name: '',
    emails: [] as ContactMethodItem[],
    phones: [] as ContactMethodItem[],
    meeting_ids: [] as ContactMethodItem[],
    company: '',
    linkedin: '',
    notes: ''
  });

  const modalRef = useRef<HTMLDivElement>(null);
  const firstInputRef = useRef<HTMLInputElement>(null);

  // Initialize form data when modal opens or contact changes
  useEffect(() => {
    if (open) {
      if (contact) {
        // Edit mode - populate with existing contact data
        setForm({
          first_name: contact.first_name || '',
          last_name: contact.last_name || '',
          emails: contact.emails?.map((email, index) => ({
            id: email.id || `email-${index}`,
            value: typeof email === 'string' ? email : email.email || ''
          })) || [{ id: 'email-0', value: '' }],
          phones: contact.phones?.map((phone, index) => ({
            id: phone.id || `phone-${index}`,
            value: typeof phone === 'string' ? phone : phone.phone || ''
          })) || [{ id: 'phone-0', value: '' }],
          meeting_ids: contact.meeting_ids?.map((meeting, index) => ({
            id: meeting.id || `meeting-${index}`,
            value: typeof meeting === 'string' ? meeting : meeting.meeting_id || ''
          })) || [],
          company: contact.company || '',
          linkedin: contact.linkedin || contact.linkedin_link || '',
          notes: contact.notes || contact.description || ''
        });
      } else {
        // Add mode - start with empty form
        setForm({
          first_name: '',
          last_name: '',
          emails: [{ id: 'email-0', value: '' }],
          phones: [{ id: 'phone-0', value: '' }],
          meeting_ids: [],
          company: '',
          linkedin: '',
          notes: ''
        });
      }

      // Focus first input after modal opens
      setTimeout(() => {
        firstInputRef.current?.focus();
      }, 150);
    }
  }, [open, contact]);

  // Handle escape key and body styles
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && open) {
        onOpenChange(false);
      }
    };

    if (open) {
      // Apply glass background when modal is open
      document.body.style.background = 'linear-gradient(to bottom right, rgb(199 210 254 / 0.4), rgb(255 255 255), rgb(209 250 229 / 0.4))';
      document.body.style.fontFamily = 'Plus Jakarta Sans, sans-serif';
      document.addEventListener('keydown', handleEscape);
    }

    return () => {
      if (open) {
        // Reset body styles when modal closes
        document.body.style.background = '';
        document.body.style.fontFamily = '';
        document.removeEventListener('keydown', handleEscape);
      }
    };
  }, [open, onOpenChange]);

  const handleOverlayClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onOpenChange(false);
    }
  };

  const addItem = (type: 'emails' | 'phones' | 'meeting_ids') => {
    const newId = `${type}-${Date.now()}`;
    setForm(prev => ({
      ...prev,
      [type]: [...prev[type], { id: newId, value: '' }]
    }));
  };

  const removeItem = (type: 'emails' | 'phones' | 'meeting_ids', id: string) => {
    setForm(prev => ({
      ...prev,
      [type]: prev[type].filter(item => item.id !== id)
    }));
  };

  const updateItem = (type: 'emails' | 'phones' | 'meeting_ids', id: string, value: string) => {
    setForm(prev => ({
      ...prev,
      [type]: prev[type].map(item => item.id === id ? { ...item, value } : item)
    }));
  };

  const moveItem = (type: 'emails' | 'phones' | 'meeting_ids', fromIndex: number, toIndex: number) => {
    setForm(prev => {
      const items = [...prev[type]];
      const [movedItem] = items.splice(fromIndex, 1);
      items.splice(toIndex, 0, movedItem);
      return { ...prev, [type]: items };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Prepare data for submission in the format expected by contact handlers
    const contactData: any = {
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      emails: form.emails.filter(email => email.value.trim()).map(email => email.value.trim()),
      phones: form.phones.filter(phone => phone.value.trim()).map(phone => phone.value.trim()),
      meeting_ids: form.meeting_ids.filter(meeting => meeting.value.trim()).map(meeting => ({ 
        meeting_id: meeting.value.trim(),
        platform: 'zoom' // default platform
      })),
      company: form.company.trim(),
      linkedin_link: form.linkedin.trim(), // Note: handler expects linkedin_link
      notes: form.notes.trim()
    };

    // Remove empty fields
    Object.keys(contactData).forEach(key => {
      const value = contactData[key];
      if (value === '' || (Array.isArray(value) && value.length === 0)) {
        delete contactData[key];
      }
    });

    try {
      await onSubmit(contactData);
    } catch (error) {
      logger.error('Error submitting contact:', { error });
    }
  };

  const renderList = (
    type: 'emails' | 'phones' | 'meeting_ids',
    items: ContactMethodItem[],
    placeholder: string,
    label: string
  ) => (
    <div className="px-6 py-5 space-y-4">
      <h3 className="text-sm font-medium text-zinc-800">{label}</h3>
      <ul className="space-y-2">
        {items.map((item, index) => (
          <li key={item.id} className="flex items-center gap-2 p-2 rounded-lg bg-white/30 group">
            <GripVertical 
              className="w-4 h-4 text-zinc-500 cursor-grab" 
              onMouseDown={(e) => {
                // Simple drag to reorder implementation
                let startY = e.clientY;
                const handleMouseMove = (e: MouseEvent) => {
                  const deltaY = e.clientY - startY;
                  if (Math.abs(deltaY) > 30) { // Threshold for reordering
                    const direction = deltaY > 0 ? 1 : -1;
                    const newIndex = Math.max(0, Math.min(items.length - 1, index + direction));
                    if (newIndex !== index) {
                      moveItem(type, index, newIndex);
                      startY = e.clientY;
                    }
                  }
                };
                const handleMouseUp = () => {
                  document.removeEventListener('mousemove', handleMouseMove);
                  document.removeEventListener('mouseup', handleMouseUp);
                };
                document.addEventListener('mousemove', handleMouseMove);
                document.addEventListener('mouseup', handleMouseUp);
              }}
            />
            <input
              type={type === 'emails' ? 'email' : 'text'}
              value={item.value}
              onChange={(e) => updateItem(type, item.id, e.target.value)}
              className="flex-1 bg-transparent text-sm outline-none placeholder-zinc-500 text-zinc-800"
              placeholder={placeholder}
              data-testid={`${type.slice(0, -1)}-input`}
              aria-label={label}
            />
            <button
              type="button"
              onClick={() => removeItem(type, item.id)}
              className="text-zinc-500 hover:text-red-600 transition"
              aria-label="Remove"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => addItem(type)}
        className="flex items-center gap-2 text-sm text-indigo-600 hover:text-indigo-700 transition"
      >
        <Plus className="w-4 h-4" />
        Add another {type === 'meeting_ids' ? 'ID' : 'entry'}
      </button>
    </div>
  );

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50" data-testid="add-contact-modal">
      {/* Overlay */}
      <div 
        className="fixed inset-0 bg-zinc-900/20 backdrop-blur-sm transition-opacity"
        onClick={handleOverlayClick}
        data-testid="modal-backdrop"
      />
      
      {/* Modal */}
      <div className="fixed inset-0 flex items-start justify-center pt-20 overflow-y-auto pointer-events-none">
        <div 
          ref={modalRef}
          className="w-full max-w-2xl max-h-[calc(100vh-6rem)] flex flex-col overflow-hidden rounded-2xl border border-white/30 bg-white/20 backdrop-blur-lg shadow-2xl ring-1 ring-white/20 pointer-events-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modalTitle"
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 py-4 border-b border-white/20">
            <h2 id="modalTitle" className="text-xl font-semibold tracking-tight text-zinc-800" data-testid="modal-title">
              {title || (contact ? 'Update Contact' : 'Add Contact')}
            </h2>
            <button
              onClick={() => onOpenChange(false)}
              className="text-zinc-600 hover:text-zinc-800 transition"
              aria-label="Close"
              data-testid="modal-close-btn"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Form */}
          <form 
            onSubmit={handleSubmit}
            className="flex-1 overflow-y-auto divide-y divide-white/20 scrollbar-thin scrollbar-thumb-zinc-400/50 scrollbar-track-transparent"
          >
            {/* Name */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 px-6 py-5">
              <div>
                <label className="block text-sm mb-1 text-zinc-800">
                  First Name<span className="text-indigo-600">*</span>
                </label>
                <input
                  ref={firstInputRef}
                  required
                  value={form.first_name}
                  onChange={(e) => setForm(prev => ({ ...prev, first_name: e.target.value }))}
                  placeholder="Dana"
                  className="w-full rounded-lg bg-white/30 focus:bg-white/50 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition text-zinc-800 placeholder-zinc-500"
                  data-testid="first-name-input"
                  aria-label="First name"
                />
              </div>
              <div>
                <label className="block text-sm mb-1 text-zinc-800">
                  Last Name<span className="text-indigo-600">*</span>
                </label>
                <input
                  required
                  value={form.last_name}
                  onChange={(e) => setForm(prev => ({ ...prev, last_name: e.target.value }))}
                  placeholder="Scully"
                  className="w-full rounded-lg bg-white/30 focus:bg-white/50 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition text-zinc-800 placeholder-zinc-500"
                  data-testid="last-name-input"
                  aria-label="Last name"
                />
              </div>
            </div>

            {/* Emails */}
            {renderList('emails', form.emails, 'jane@doe.com', 'E-mails')}

            {/* Phones */}
            {renderList('phones', form.phones, '+1 555-1234', 'Phones')}

            {/* Meeting IDs */}
            {renderList('meeting_ids', form.meeting_ids, 'https://zoom.us/j/...', 'Meeting IDs')}

            {/* Misc */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 px-6 py-5">
              <div>
                <label className="block text-sm mb-1 text-zinc-800">Company</label>
                <input
                  value={form.company}
                  onChange={(e) => setForm(prev => ({ ...prev, company: e.target.value }))}
                  placeholder="Acme Inc."
                  className="w-full rounded-lg bg-white/30 focus:bg-white/50 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition text-zinc-800 placeholder-zinc-500"
                  data-testid="company-input"
                  aria-label="Company"
                />
              </div>
              <div>
                <label className="block text-sm mb-1 text-zinc-800">LinkedIn URL</label>
                <input
                  value={form.linkedin}
                  onChange={(e) => setForm(prev => ({ ...prev, linkedin: e.target.value }))}
                  placeholder="https://linkedin.com/in/"
                  className="w-full rounded-lg bg-white/30 focus:bg-white/50 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition text-zinc-800 placeholder-zinc-500"
                  data-testid="linkedin-input"
                  aria-label="LinkedIn URL"
                />
              </div>
            </div>

            {/* Notes */}
            <div className="px-6 py-5">
              <label className="block text-sm mb-1 text-zinc-800">Note</label>
              <textarea
                rows={4}
                value={form.notes}
                onChange={(e) => setForm(prev => ({ ...prev, notes: e.target.value }))}
                placeholder="Important details…"
                className="w-full rounded-lg bg-white/30 focus:bg-white/50 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-indigo-500 transition text-zinc-800 placeholder-zinc-500"
              />
            </div>
          </form>

          {/* Footer */}
          <div className="flex justify-end gap-3 px-6 py-4 border-t border-white/20">
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className="px-4 py-2 text-sm rounded-lg hover:bg-white/30 transition text-zinc-800"
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              form="contactForm"
              onClick={handleSubmit}
              disabled={loading}
              className="px-4 py-2 bg-indigo-500/80 hover:bg-indigo-500 text-white text-sm font-medium rounded-lg shadow-md transition disabled:opacity-50 disabled:cursor-not-allowed"
              data-testid="create-contact-btn"
            >
              {loading ? 'Saving...' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ContactModal;