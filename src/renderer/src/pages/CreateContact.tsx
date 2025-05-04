import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { FaArrowLeft } from 'react-icons/fa';
import ContactForm from '../components/ContactForm';

const CreateContact = () => {
  const navigate = useNavigate();

  const handleCancel = () => {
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
      
      <ContactForm onCancel={handleCancel} />
    </div>
  );
};

export default CreateContact; 