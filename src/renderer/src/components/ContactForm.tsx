import React, { useState, useEffect } from 'react';
import { Contact } from '../types/index';

interface ContactFormProps {
  contact?: Partial<Contact> | null;
  onSave: (contact: Partial<Contact>) => void;
  onCancel: () => void;
}

export const ContactForm: React.FC<ContactFormProps> = ({ contact, onSave, onCancel }) => {
  const [formData, setFormData] = useState<Partial<Contact>>(contact || {});

  useEffect(() => {
    setFormData(contact || {});
  }, [contact]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(formData);
  };

  return (
    <form onSubmit={handleSubmit}>
      {/* Add form fields for all contact properties */}
      <button type="submit">Save</button>
      <button type="button" onClick={onCancel}>Cancel</button>
    </form>
  );
};
