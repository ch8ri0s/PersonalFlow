import React from 'react';
import { useNavigate } from 'react-router-dom';
import { ContactForm } from '../components/ContactForm';
import { Contact } from '../types/index';

export const NewContact: React.FC = () => {
  const navigate = useNavigate();

  const handleSave = async (contact: Partial<Contact>) => {
    try {
      const result = await (window.api as any).invoke('contact:create', contact);
      if (result.success) {
        navigate(`/contacts/${result.data.id}`);
      } else {
        // handle error
      }
    } catch (err) {
      // handle error
    }
  };

  return (
    <div>
      <h1>New Contact</h1>
      <ContactForm onSave={handleSave} onCancel={() => navigate('/contacts')} />
    </div>
  );
}; 