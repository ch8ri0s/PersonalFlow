import React, { useState, useEffect } from 'react';
import { FaTimes } from 'react-icons/fa';
import '../styles/OrganizationForm.css';
import { Organization, OrganizationFormProps } from '../types/index';

interface FormData {
  id: string;
  name: string;
  industry: string;
  website: string;
  linkedinUrl: string;
  description: string;
  size: string;
  location: string;
  tags: string[];
  created_at: number;
  updated_at: number;
  [key: string]: any;
}

interface FormErrors {
  name?: string;
  website?: string;
  linkedinUrl?: string;
  [key: string]: string | undefined;
}

const OrganizationForm: React.FC<OrganizationFormProps> = ({
  initialData = null,
  onSubmit,
  onCancel,
  isLoading = false,
}) => {
  const [formData, setFormData] = useState<FormData>({
    id: initialData?.id || '',
    name: initialData?.name || '',
    industry: initialData?.industry || '',
    website: initialData?.website || '',
    linkedinUrl: initialData?.linkedinUrl || '',
    description: initialData?.description || '',
    size: initialData?.size || '',
    location: initialData?.location || '',
    tags: initialData?.tags || [],
    created_at: initialData?.created_at || Date.now(),
    updated_at: Date.now(),
  });

  const [errors, setErrors] = useState<FormErrors>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [tagInput, setTagInput] = useState<string>('');

  const validateField = (name: string, value: any): string => {
    switch (name) {
      case 'name':
        return !value ? 'Organization name is required' : '';
      case 'website':
        if (
          value &&
          !/^(https?:\/\/)?([\w-]+\.)+[\w-]+(\/[\w- ./?%&=]*)?$/.test(value)
        ) {
          return 'Please enter a valid website URL';
        }
        return '';
      case 'linkedinUrl':
        if (
          value &&
          !/^(https?:\/\/)?([\w-]+\.)?linkedin\.com\/company\/[\w-]+\/?$/.test(
            value
          )
        ) {
          return 'Please enter a valid LinkedIn company URL';
        }
        return '';
      default:
        return '';
    }
  };

  const handleChange = (
    e: React.ChangeEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >
  ): void => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    setTouched((prev) => ({ ...prev, [name]: true }));

    const error = validateField(name, value);
    setErrors((prev) => ({ ...prev, [name]: error }));
  };

  const handleBlur = (
    e: React.FocusEvent<
      HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
    >
  ): void => {
    const { name, value } = e.target;
    setTouched((prev) => ({ ...prev, [name]: true }));
    const error = validateField(name, value);
    setErrors((prev) => ({ ...prev, [name]: error }));
  };

  const handleTagInputKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>
  ): void => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      const newTag = tagInput.trim();
      if (newTag && !formData.tags.includes(newTag)) {
        setFormData((prev) => ({
          ...prev,
          tags: [...prev.tags, newTag],
        }));
      }
      setTagInput('');
    }
  };

  const removeTag = (tagToRemove: string): void => {
    setFormData((prev) => ({
      ...prev,
      tags: prev.tags.filter((tag) => tag !== tagToRemove),
    }));
  };

  const handleSubmit = async (
    e: React.FormEvent<HTMLFormElement>
  ): Promise<void> => {
    e.preventDefault();

    // Validate all fields
    const newErrors: FormErrors = {};
    Object.keys(formData).forEach((key) => {
      const error = validateField(key, formData[key]);
      if (error) newErrors[key] = error;
    });

    if (Object.keys(newErrors).length === 0) {
      // Create a valid Organization object from form data
      const organizationData: Organization = {
        id: formData.id || crypto.randomUUID(),
        name: formData.name,
        description: formData.description,
        website: formData.website,
        industry: formData.industry,
        size: formData.size,
        location: formData.location,
        linkedinUrl: formData.linkedinUrl,
        tags: formData.tags,
        created_at: formData.created_at,
        updated_at: Date.now(),
      };
      onSubmit(organizationData);
    } else {
      setErrors(newErrors);
      setTouched(
        Object.keys(formData).reduce(
          (acc, key) => ({ ...acc, [key]: true }),
          {}
        )
      );
    }
  };

  return (
    <form className="organization-form" onSubmit={handleSubmit}>
      <div className="form-section">
        <h2>{initialData ? 'Edit Organization' : 'New Organization'}</h2>

        <div className="form-group">
          <label htmlFor="name">
            Organization Name <span className="required">*</span>
          </label>
          <input
            type="text"
            id="name"
            name="name"
            value={formData.name}
            onChange={handleChange}
            onBlur={handleBlur}
            className={errors.name && touched.name ? 'error' : ''}
            disabled={isLoading}
            required
          />
          {errors.name && touched.name && (
            <div className="error-message">{errors.name}</div>
          )}
        </div>

        <div className="form-group">
          <label htmlFor="industry">Industry</label>
          <input
            type="text"
            id="industry"
            name="industry"
            value={formData.industry}
            onChange={handleChange}
            disabled={isLoading}
          />
        </div>

        <div className="form-group">
          <label htmlFor="website">Website</label>
          <input
            type="url"
            id="website"
            name="website"
            value={formData.website}
            onChange={handleChange}
            onBlur={handleBlur}
            className={errors.website && touched.website ? 'error' : ''}
            disabled={isLoading}
          />
          {errors.website && touched.website && (
            <div className="error-message">{errors.website}</div>
          )}
        </div>

        <div className="form-group">
          <label htmlFor="linkedinUrl">LinkedIn Company Page</label>
          <input
            type="url"
            id="linkedinUrl"
            name="linkedinUrl"
            value={formData.linkedinUrl}
            onChange={handleChange}
            onBlur={handleBlur}
            className={errors.linkedinUrl && touched.linkedinUrl ? 'error' : ''}
            disabled={isLoading}
          />
          {errors.linkedinUrl && touched.linkedinUrl && (
            <div className="error-message">{errors.linkedinUrl}</div>
          )}
        </div>

        <div className="form-group">
          <label htmlFor="description">Description</label>
          <textarea
            id="description"
            name="description"
            value={formData.description}
            onChange={handleChange}
            disabled={isLoading}
            rows={4}
          />
        </div>

        <div className="form-group">
          <label htmlFor="size">Company Size</label>
          <select
            id="size"
            name="size"
            value={formData.size}
            onChange={handleChange}
            disabled={isLoading}
          >
            <option value="">Select size</option>
            <option value="1-10">1-10 employees</option>
            <option value="11-50">11-50 employees</option>
            <option value="51-200">51-200 employees</option>
            <option value="201-500">201-500 employees</option>
            <option value="501-1000">501-1000 employees</option>
            <option value="1001+">1001+ employees</option>
          </select>
        </div>

        <div className="form-group">
          <label htmlFor="location">Location</label>
          <input
            type="text"
            id="location"
            name="location"
            value={formData.location}
            onChange={handleChange}
            disabled={isLoading}
          />
        </div>

        <div className="form-group">
          <label htmlFor="tags">Tags</label>
          <div className="tags-input-container">
            <div className="tags-list">
              {formData.tags.map((tag: string) => (
                <span key={tag} className="tag">
                  {tag}
                  <button
                    type="button"
                    className="remove-tag"
                    onClick={() => removeTag(tag)}
                    disabled={isLoading}
                  >
                    <FaTimes />
                  </button>
                </span>
              ))}
            </div>
            <input
              type="text"
              id="tagInput"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={handleTagInputKeyDown}
              placeholder="Add tags... (press Enter)"
              disabled={isLoading}
            />
          </div>
        </div>

        <div className="form-actions">
          <button
            type="button"
            className="cancel-button"
            onClick={onCancel}
            disabled={isLoading}
          >
            Cancel
          </button>
          <button type="submit" className="submit-button" disabled={isLoading}>
            {isLoading
              ? 'Saving...'
              : initialData
              ? 'Update Organization'
              : 'Create Organization'}
          </button>
        </div>
      </div>
    </form>
  );
};

export default OrganizationForm;
