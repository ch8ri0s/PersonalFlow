import React, { FC, useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import '../styles/ContactForm.css';
import { Contact } from '../types';

interface ContactFormProps {
  contact?: Contact;
  onCancel: () => void;
}

interface FormData {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  company: string;
  jobTitle: string;
  notes: string;
  linkedin: string;
  twitter: string;
  website: string;
  [key: string]: string;
}

interface FormErrors {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  linkedin?: string;
  twitter?: string;
  website?: string;
  [key: string]: string | undefined;
}

const ContactForm: React.FC<ContactFormProps> = ({ contact, onCancel }) => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState<FormData>({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    company: '',
    jobTitle: '',
    notes: '',
    linkedin: '',
    twitter: '',
    website: '',
  });

  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [touchedFields, setTouchedFields] = useState<Record<string, boolean>>(
    {}
  );
  const [formStatus, setFormStatus] = useState<
    'idle' | 'saving' | 'success' | 'error'
  >('idle');

  // If contact is provided, populate the form with contact data
  useEffect(() => {
    if (contact) {
      console.log('Contact data received:', contact);
      setFormData({
        firstName: contact.first_name || '',
        lastName: contact.last_name || '',
        email: contact.email || '',
        phone: contact.phone || '',
        company: contact.company || contact.organization || '',
        jobTitle: contact.job_title || '',
        notes: contact.notes ? contact.notes.join('\n') : '',
        linkedin: contact.linkedin || '',
        twitter: contact.twitter || '',
        website: contact.website || '',
      });
    }
  }, [contact]);

  const validateForm = () => {
    const newErrors: FormErrors = {};

    if (!formData.firstName.trim()) {
      newErrors.firstName = 'First name is required';
    }

    if (!formData.lastName.trim()) {
      newErrors.lastName = 'Last name is required';
    }

    if (formData.email && !/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = 'Email is invalid';
    }

    if (formData.phone && !/^[\d\s+()-]+$/.test(formData.phone)) {
      newErrors.phone = 'Phone number is invalid';
    }

    if (formData.linkedin && !formData.linkedin.includes('linkedin.com')) {
      newErrors.linkedin = 'Please enter a valid LinkedIn URL';
    }

    if (formData.twitter && !formData.twitter.includes('twitter.com')) {
      newErrors.twitter = 'Please enter a valid Twitter URL';
    }

    if (formData.website && !/^https?:\/\/.*/.test(formData.website)) {
      newErrors.website = 'Please enter a valid website URL';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));

    // Clear error when user starts typing
    if (errors[name]) {
      setErrors((prev) => ({
        ...prev,
        [name]: undefined,
      }));
    }
  };

  const handleBlur = (
    e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name } = e.target;
    setTouchedFields((prev) => ({
      ...prev,
      [name]: true,
    }));
    validateForm();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!validateForm()) {
      return;
    }

    setIsSubmitting(true);
    setFormStatus('saving');

    try {
      let result;

      // Map form fields to the expected backend structure without user_id and org_id
      const contactData = {
        first_name: formData.firstName,
        last_name: formData.lastName,
        email: formData.email || null,
        phone: formData.phone || null,
        company: formData.company || null,
        job_title: formData.jobTitle || null,
        notes: formData.notes || null,
        linkedin: formData.linkedin || null,
        twitter: formData.twitter || null,
        website: formData.website || null,
      };

      console.log('Sending contact data:', contactData);

      if (contact && contact.id) {
        // Update existing contact
        result = await (window.api as any).updateContact({
          id: contact.id,
          ...contactData,
        });
      } else {
        // Create new contact
        result = await (window.api as any).createContact(contactData);
      }

      console.log('API response:', result);

      // Handle different response formats - check if result is directly the data or has a success property
      if (result) {
        if (result.success === true) {
          // Standard success response with success flag
          setFormStatus('success');
          setTimeout(() => {
            if (contact && contact.id) {
              navigate(`/contacts/${contact.id}`);
            } else if (result.data && result.data.id) {
              navigate(`/contacts/${result.data.id}`);
            } else {
              navigate('/contacts');
            }
          }, 1000);
        } else if (result.id) {
          // Direct entity response (success, but no success flag)
          setFormStatus('success');
          setTimeout(() => {
            navigate(`/contacts/${result.id}`);
          }, 1000);
        } else if (typeof result === 'object') {
          // Some other response format, try to extract error message
          if (result.error || result.message) {
            setFormStatus('error');
            throw new Error(result.error || result.message);
          } else {
            setFormStatus('success'); // Assume success if we can't determine failure
            setTimeout(() => navigate('/contacts'), 1000);
          }
        } else {
          setFormStatus('error');
          throw new Error('Unknown response format');
        }
      } else {
        setFormStatus('error');
        throw new Error('No response received');
      }
    } catch (error) {
      console.error(
        `Error ${contact ? 'updating' : 'creating'} contact:`,
        error
      );
      setFormStatus('error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderFormStatus = () => {
    switch (formStatus) {
      case 'saving':
        return <div className="form-status saving">Saving contact...</div>;
      case 'success':
        return (
          <div className="form-status success">Contact saved successfully!</div>
        );
      case 'error':
        return (
          <div className="form-status error">
            Error saving contact. Please try again.
          </div>
        );
      default:
        return null;
    }
  };

  return (
    <div className="contact-form-container">
      <form className="contact-form" onSubmit={handleSubmit}>
        {renderFormStatus()}

        <div className="form-section">
          <h3>Basic Information</h3>
          <div className="form-grid">
            <div className="form-group">
              <label htmlFor="firstName">
                First Name <span className="required">*</span>
              </label>
              <input
                type="text"
                id="firstName"
                name="firstName"
                value={formData.firstName}
                onChange={handleChange}
                onBlur={handleBlur}
                className={
                  errors.firstName && touchedFields.firstName ? 'error' : ''
                }
                disabled={isSubmitting}
                required
                autoFocus
              />
              {errors.firstName && touchedFields.firstName && (
                <div className="error-message">{errors.firstName}</div>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="lastName">
                Last Name <span className="required">*</span>
              </label>
              <input
                type="text"
                id="lastName"
                name="lastName"
                value={formData.lastName}
                onChange={handleChange}
                onBlur={handleBlur}
                className={
                  errors.lastName && touchedFields.lastName ? 'error' : ''
                }
                disabled={isSubmitting}
                required
              />
              {errors.lastName && touchedFields.lastName && (
                <div className="error-message">{errors.lastName}</div>
              )}
            </div>
          </div>
        </div>

        <div className="form-section">
          <h3>Contact Details</h3>
          <div className="form-grid">
            <div className="form-group">
              <label htmlFor="email">Email</label>
              <input
                type="email"
                id="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                onBlur={handleBlur}
                className={errors.email && touchedFields.email ? 'error' : ''}
                disabled={isSubmitting}
                placeholder="example@email.com"
              />
              {errors.email && touchedFields.email && (
                <div className="error-message">{errors.email}</div>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="phone">Phone</label>
              <input
                type="tel"
                id="phone"
                name="phone"
                value={formData.phone}
                onChange={handleChange}
                onBlur={handleBlur}
                className={errors.phone && touchedFields.phone ? 'error' : ''}
                disabled={isSubmitting}
                placeholder="+1 (555) 123-4567"
              />
              {errors.phone && touchedFields.phone && (
                <div className="error-message">{errors.phone}</div>
              )}
            </div>
          </div>
        </div>

        <div className="form-section">
          <h3>Professional Information</h3>
          <div className="form-grid">
            <div className="form-group">
              <label htmlFor="company">Company</label>
              <input
                type="text"
                id="company"
                name="company"
                value={formData.company}
                onChange={handleChange}
                disabled={isSubmitting}
                placeholder="Company name"
              />
            </div>

            <div className="form-group">
              <label htmlFor="jobTitle">Job Title</label>
              <input
                type="text"
                id="jobTitle"
                name="jobTitle"
                value={formData.jobTitle}
                onChange={handleChange}
                disabled={isSubmitting}
                placeholder="Current role"
              />
            </div>
          </div>
        </div>

        <div className="form-section">
          <h3>Social & Web</h3>
          <div className="form-grid">
            <div className="form-group full-width">
              <label htmlFor="linkedin">LinkedIn Profile</label>
              <div className="input-with-icon">
                <i className="fab fa-linkedin"></i>
                <input
                  type="url"
                  id="linkedin"
                  name="linkedin"
                  value={formData.linkedin}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  className={
                    errors.linkedin && touchedFields.linkedin ? 'error' : ''
                  }
                  disabled={isSubmitting}
                  placeholder="https://linkedin.com/in/username"
                />
              </div>
              {errors.linkedin && touchedFields.linkedin && (
                <div className="error-message">{errors.linkedin}</div>
              )}
            </div>

            <div className="form-group full-width">
              <label htmlFor="twitter">Twitter Profile</label>
              <div className="input-with-icon">
                <i className="fab fa-twitter"></i>
                <input
                  type="url"
                  id="twitter"
                  name="twitter"
                  value={formData.twitter}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  className={
                    errors.twitter && touchedFields.twitter ? 'error' : ''
                  }
                  disabled={isSubmitting}
                  placeholder="https://twitter.com/username"
                />
              </div>
              {errors.twitter && touchedFields.twitter && (
                <div className="error-message">{errors.twitter}</div>
              )}
            </div>

            <div className="form-group full-width">
              <label htmlFor="website">Website</label>
              <div className="input-with-icon">
                <i className="fas fa-globe"></i>
                <input
                  type="url"
                  id="website"
                  name="website"
                  value={formData.website}
                  onChange={handleChange}
                  onBlur={handleBlur}
                  className={
                    errors.website && touchedFields.website ? 'error' : ''
                  }
                  disabled={isSubmitting}
                  placeholder="https://example.com"
                />
              </div>
              {errors.website && touchedFields.website && (
                <div className="error-message">{errors.website}</div>
              )}
            </div>
          </div>
        </div>

        <div className="form-section">
          <h3>Additional Information</h3>
          <div className="form-group full-width">
            <label htmlFor="notes">Notes</label>
            <textarea
              id="notes"
              name="notes"
              value={formData.notes}
              onChange={handleChange}
              disabled={isSubmitting}
              rows={4}
              placeholder="Add any additional notes about this contact..."
            />
          </div>
        </div>

        <div className="form-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Cancel
          </button>
          <button
            type="submit"
            className={`btn btn-primary ${isSubmitting ? 'loading' : ''}`}
            disabled={isSubmitting || Object.keys(errors).length > 0}
          >
            {isSubmitting ? (
              <>
                <span className="spinner"></span>
                {contact ? 'Updating...' : 'Creating...'}
              </>
            ) : contact ? (
              'Update Contact'
            ) : (
              'Create Contact'
            )}
          </button>
        </div>
      </form>
    </div>
  );
};

export default ContactForm;
