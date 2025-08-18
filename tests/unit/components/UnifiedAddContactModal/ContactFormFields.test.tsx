import { vi } from 'vitest';
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ContactFormFields } from '../../../../src/renderer/src/components/UnifiedAddContactModal/ContactFormFields';

// Mock the translation hook
vi.mock('../../../../src/renderer/src/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const mockFormData = {
  firstName: 'John',
  lastName: 'Doe',
  displayName: 'Johnny',
  emails: [{ id: 'email-0', value: 'john@example.com', isPrimary: true }],
  phones: [{ id: 'phone-0', value: '+1-555-0123', isPrimary: true }],
  addresses: [],
  meetingIds: [],
  company: 'Acme Corp',
  jobTitle: 'Software Engineer',
  linkedinUrl: 'https://linkedin.com/in/johndoe',
  notes: 'Met at conference',
};

const mockErrors = [
  // Empty array by default - no errors
];

const defaultProps = {
  formData: mockFormData,
  errors: mockErrors,
  onChange: vi.fn(),
};

describe('ContactFormFields', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should render all form fields', () => {
    render(<ContactFormFields {...defaultProps} />);

    expect(screen.getByDisplayValue('John')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Doe')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Acme Corp')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Software Engineer')).toBeInTheDocument();
    expect(
      screen.getByDisplayValue('https://linkedin.com/in/johndoe')
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue('Met at conference')).toBeInTheDocument();
  });

  it('should display email fields', () => {
    render(<ContactFormFields {...defaultProps} />);

    expect(screen.getByDisplayValue('john@example.com')).toBeInTheDocument();
  });

  it('should display phone fields', () => {
    render(<ContactFormFields {...defaultProps} />);

    expect(screen.getByDisplayValue('+1-555-0123')).toBeInTheDocument();
  });

  it('should handle first name change', () => {
    const mockOnChange = vi.fn();
    render(<ContactFormFields {...defaultProps} onChange={mockOnChange} />);

    const firstNameInput = screen.getByDisplayValue('John');
    fireEvent.change(firstNameInput, { target: { value: 'Jane' } });

    expect(mockOnChange).toHaveBeenCalledWith({ firstName: 'Jane' });
  });

  it('should handle last name change', () => {
    const mockOnChange = vi.fn();
    render(<ContactFormFields {...defaultProps} onChange={mockOnChange} />);

    const lastNameInput = screen.getByDisplayValue('Doe');
    fireEvent.change(lastNameInput, { target: { value: 'Smith' } });

    expect(mockOnChange).toHaveBeenCalledWith({ lastName: 'Smith' });
  });

  it('should handle company change', () => {
    const mockOnChange = vi.fn();
    render(<ContactFormFields {...defaultProps} onChange={mockOnChange} />);

    const companyInput = screen.getByDisplayValue('Acme Corp');
    fireEvent.change(companyInput, { target: { value: 'Tech Inc' } });

    expect(mockOnChange).toHaveBeenCalledWith({ company: 'Tech Inc' });
  });

  it('should handle job title change', () => {
    const mockOnChange = vi.fn();
    render(<ContactFormFields {...defaultProps} onChange={mockOnChange} />);

    const jobTitleInput = screen.getByDisplayValue('Software Engineer');
    fireEvent.change(jobTitleInput, { target: { value: 'Senior Developer' } });

    expect(mockOnChange).toHaveBeenCalledWith({ jobTitle: 'Senior Developer' });
  });

  it('should handle LinkedIn URL change', () => {
    const mockOnChange = vi.fn();
    render(<ContactFormFields {...defaultProps} onChange={mockOnChange} />);

    const linkedinInput = screen.getByDisplayValue(
      'https://linkedin.com/in/johndoe'
    );
    fireEvent.change(linkedinInput, {
      target: { value: 'https://linkedin.com/in/janesmith' },
    });

    expect(mockOnChange).toHaveBeenCalledWith({
      linkedinUrl: 'https://linkedin.com/in/janesmith',
    });
  });

  it('should handle notes change', () => {
    const mockOnChange = vi.fn();
    render(<ContactFormFields {...defaultProps} onChange={mockOnChange} />);

    const notesInput = screen.getByDisplayValue('Met at conference');
    fireEvent.change(notesInput, {
      target: { value: 'Met at networking event' },
    });

    expect(mockOnChange).toHaveBeenCalledWith({
      notes: 'Met at networking event',
    });
  });

  it('should handle email change', () => {
    const mockOnChange = vi.fn();
    render(<ContactFormFields {...defaultProps} onChange={mockOnChange} />);

    const emailInput = screen.getByDisplayValue('john@example.com');
    fireEvent.change(emailInput, { target: { value: 'john.doe@example.com' } });

    expect(mockOnChange).toHaveBeenCalledWith({
      emails: [
        { id: 'email-0', value: 'john.doe@example.com', isPrimary: true },
      ],
    });
  });

  it('should handle phone change', () => {
    const mockOnChange = vi.fn();
    render(<ContactFormFields {...defaultProps} onChange={mockOnChange} />);

    const phoneInput = screen.getByDisplayValue('+1-555-0123');
    fireEvent.change(phoneInput, { target: { value: '+1-555-0456' } });

    expect(mockOnChange).toHaveBeenCalledWith({
      phones: [{ id: 'phone-0', value: '+1-555-0456', isPrimary: true }],
    });
  });

  it('should display validation errors', () => {
    const propsWithErrors = {
      ...defaultProps,
      errors: [
        {
          field: 'firstName',
          message: 'First name is required',
          severity: 'error' as const,
        },
        {
          field: 'lastName',
          message: 'Last name is required',
          severity: 'error' as const,
        },
        {
          field: 'emails',
          message: 'At least one email is required',
          severity: 'error' as const,
        },
      ],
    };

    render(<ContactFormFields {...propsWithErrors} />);

    expect(screen.getByText('First name is required')).toBeInTheDocument();
    expect(screen.getByText('Last name is required')).toBeInTheDocument();
    expect(
      screen.getByText('At least one email is required')
    ).toBeInTheDocument();
  });

  it('should display validation warnings', () => {
    const propsWithWarnings = {
      ...defaultProps,
      errors: [
        {
          field: 'linkedinUrl',
          message: 'LinkedIn URL format looks suspicious',
          severity: 'warning' as const,
        },
      ],
    };

    render(<ContactFormFields {...propsWithWarnings} />);

    expect(
      screen.getByText('LinkedIn URL format looks suspicious')
    ).toBeInTheDocument();
  });

  it('should handle empty form data', () => {
    const emptyFormData = {
      firstName: '',
      lastName: '',
      displayName: '',
      emails: [],
      phones: [],
      addresses: [],
      meetingIds: [],
      company: '',
      jobTitle: '',
      linkedinUrl: '',
      notes: '',
    };

    render(<ContactFormFields {...defaultProps} formData={emptyFormData} />);

    expect(screen.getByPlaceholderText('Enter first name')).toHaveValue('');
    expect(screen.getByPlaceholderText('Enter last name')).toHaveValue('');
    expect(screen.getByPlaceholderText('Enter company name')).toHaveValue('');
  });
});
