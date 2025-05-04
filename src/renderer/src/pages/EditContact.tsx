import React, { useState, useEffect } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { FaArrowLeft } from 'react-icons/fa';
import ContactForm from '../components/ContactForm';
import { Contact } from '../types';

interface ContactApiResponse {
  success: boolean;
  message?: string;
  data?: Contact;
}

const EditContact: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [contact, setContact] = useState<Contact | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    const loadContact = async () => {
      setIsLoading(true);
      try {
        const result = (await window.api.getContactById(
          id!
        )) as ContactApiResponse;
        if (result.success) {
          setContact(result.data || null);
        } else {
          console.error('Failed to load contact:', result.message);
          alert('Failed to load contact: ' + result.message);
        }
      } catch (error) {
        console.error('Error loading contact:', error);
        alert(
          'Error loading contact: ' +
            (error instanceof Error ? error.message : 'Unknown error')
        );
      } finally {
        setIsLoading(false);
      }
    };

    if (id) {
      loadContact();
    }
  }, [id]);

  const handleCancel = () => {
    navigate(`/contacts/${id}`);
  };

  if (isLoading) {
    return (
      <div className="loading-indicator">
        <p>Loading contact details...</p>
      </div>
    );
  }

  if (!contact) {
    return (
      <div className="error-state">
        <p>Contact not found.</p>
        <Link to="/contacts" className="btn btn-primary">
          <FaArrowLeft /> Back to Contacts
        </Link>
      </div>
    );
  }

  return (
    <div className="edit-contact-container">
      <div className="section-header">
        <Link to={`/contacts/${id}`} className="back-button">
          <FaArrowLeft /> Back to Contact
        </Link>
        <h2>Edit Contact</h2>
      </div>

      <ContactForm contact={contact} onCancel={handleCancel} />
    </div>
  );
};

export default EditContact;
