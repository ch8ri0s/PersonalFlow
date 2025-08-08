import React from 'react';
import { Link, useNavigate } from 'react-router';
import { FaArrowLeft } from 'react-icons/fa';
import { ContactForm } from '../components/ContactForm';
import { logger } from '../utils/logger';

const CreateContact = () => {
  const navigate = useNavigate();

  const handleCancel = () => {
    navigate('/contacts');
  };

  const handleSave = (contact: any) => {
    // Handle contact creation
    logger.info('Creating contact:', contact);
    navigate('/contacts');
  };

  return (
    <div className="create-contact-container">
      <div className="section-header">
        <Link to="/contacts" className="back-button">
          <FaArrowLeft /> Back to Contacts
        </Link>
        <h2>Create New Contact</h2>
      </div>

      <ContactForm onCancel={handleCancel} onSave={handleSave} />
    </div>
  );
};

export default CreateContact;
