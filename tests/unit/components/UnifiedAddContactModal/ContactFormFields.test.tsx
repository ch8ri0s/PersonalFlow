import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { ContactFormFields } from '../../../../src/renderer/src/components/UnifiedAddContactModal/ContactFormFields';

// Mock the translation hook
jest.mock('../../../../src/renderer/src/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const mockFormData = {
  firstName: 'John',
  lastName: 'Doe',
  displayName: 'Johnny',
  emails: [{ email: 'john@example.com', type: 'work', isPrimary: true }],
  phones: [{ phone: '+1-555-0123', type: 'work', isPrimary: true }],
  addresses: [],
  meetingIds: [],
  company: 'Acme Corp',
  jobTitle: 'Software Engineer',
  linkedinUrl: 'https://linkedin.com/in/johndoe',
  notes: 'Met at conference',
};

const mockValidation = {
  isValid: true,
  errors: {
    firstName: '',
    lastName: '',
    emails: '',
  },
  warnings: [],
};

const defaultProps = {
  formData: mockFormData,
  validation: mockValidation,
  onChange: jest.fn(),
  onEmailAdd: jest.fn(),
  onEmailRemove: jest.fn(),
  onEmailUpdate: jest.fn(),
  onPhoneAdd: jest.fn(),
  onPhoneRemove: jest.fn(),
  onPhoneUpdate: jest.fn(),
};

describe('ContactFormFields', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should render all form fields', () => {
    render(<ContactFormFields {...defaultProps} />);

    expect(screen.getByDisplayValue('John')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Doe')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Johnny')).toBeInTheDocument();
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
    expect(screen.getByDisplayValue('work')).toBeInTheDocument();
  });

  it('should display phone fields', () => {
    render(<ContactFormFields {...defaultProps} />);

    expect(screen.getByDisplayValue('+1-555-0123')).toBeInTheDocument();
    expect(screen.getByDisplayValue('work')).toBeInTheDocument();
  });

  it('should handle first name change', () => {
    const mockOnChange = jest.fn();
    render(<ContactFormFields {...defaultProps} onChange={mockOnChange} />);

    const firstNameInput = screen.getByDisplayValue('John');
    fireEvent.change(firstNameInput, { target: { value: 'Jane' } });

    expect(mockOnChange).toHaveBeenCalledWith({ firstName: 'Jane' });
  });

  it('should handle last name change', () => {
    const mockOnChange = jest.fn();
    render(<ContactFormFields {...defaultProps} onChange={mockOnChange} />);

    const lastNameInput = screen.getByDisplayValue('Doe');
    fireEvent.change(lastNameInput, { target: { value: 'Smith' } });

    expect(mockOnChange).toHaveBeenCalledWith({ lastName: 'Smith' });
  });

  it('should handle company change', () => {
    const mockOnChange = jest.fn();
    render(<ContactFormFields {...defaultProps} onChange={mockOnChange} />);

    const companyInput = screen.getByDisplayValue('Acme Corp');
    fireEvent.change(companyInput, { target: { value: 'Tech Inc' } });

    expect(mockOnChange).toHaveBeenCalledWith({ company: 'Tech Inc' });
  });

  it('should handle job title change', () => {
    const mockOnChange = jest.fn();
    render(<ContactFormFields {...defaultProps} onChange={mockOnChange} />);

    const jobTitleInput = screen.getByDisplayValue('Software Engineer');
    fireEvent.change(jobTitleInput, { target: { value: 'Senior Developer' } });

    expect(mockOnChange).toHaveBeenCalledWith({ jobTitle: 'Senior Developer' });
  });

  it('should handle LinkedIn URL change', () => {
    const mockOnChange = jest.fn();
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
    const mockOnChange = jest.fn();
    render(<ContactFormFields {...defaultProps} onChange={mockOnChange} />);

    const notesInput = screen.getByDisplayValue('Met at conference');
    fireEvent.change(notesInput, {
      target: { value: 'Met at networking event' },
    });

    expect(mockOnChange).toHaveBeenCalledWith({
      notes: 'Met at networking event',
    });
  });

  it('should handle add email button click', () => {
    const mockOnEmailAdd = jest.fn();
    render(<ContactFormFields {...defaultProps} onEmailAdd={mockOnEmailAdd} />);

    const addEmailButton = screen.getByRole('button', { name: /add email/i });
    fireEvent.click(addEmailButton);

    expect(mockOnEmailAdd).toHaveBeenCalled();
  });

  it('should handle remove email button click', () => {
    const mockOnEmailRemove = jest.fn();
    render(
      <ContactFormFields {...defaultProps} onEmailRemove={mockOnEmailRemove} />
    );

    const removeEmailButton = screen.getByRole('button', {
      name: /remove email/i,
    });
    fireEvent.click(removeEmailButton);

    expect(mockOnEmailRemove).toHaveBeenCalledWith(0);
  });

  it('should handle email update', () => {
    const mockOnEmailUpdate = jest.fn();
    render(
      <ContactFormFields {...defaultProps} onEmailUpdate={mockOnEmailUpdate} />
    );

    const emailInput = screen.getByDisplayValue('john@example.com');
    fireEvent.change(emailInput, { target: { value: 'john.doe@example.com' } });

    expect(mockOnEmailUpdate).toHaveBeenCalledWith(0, {
      email: 'john.doe@example.com',
      type: 'work',
      isPrimary: true,
    });
  });

  it('should handle add phone button click', () => {
    const mockOnPhoneAdd = jest.fn();
    render(<ContactFormFields {...defaultProps} onPhoneAdd={mockOnPhoneAdd} />);

    const addPhoneButton = screen.getByRole('button', { name: /add phone/i });
    fireEvent.click(addPhoneButton);

    expect(mockOnPhoneAdd).toHaveBeenCalled();
  });

  it('should handle remove phone button click', () => {
    const mockOnPhoneRemove = jest.fn();
    render(
      <ContactFormFields {...defaultProps} onPhoneRemove={mockOnPhoneRemove} />
    );

    const removePhoneButton = screen.getByRole('button', {
      name: /remove phone/i,
    });
    fireEvent.click(removePhoneButton);

    expect(mockOnPhoneRemove).toHaveBeenCalledWith(0);
  });

  it('should handle phone update', () => {
    const mockOnPhoneUpdate = jest.fn();
    render(
      <ContactFormFields {...defaultProps} onPhoneUpdate={mockOnPhoneUpdate} />
    );

    const phoneInput = screen.getByDisplayValue('+1-555-0123');
    fireEvent.change(phoneInput, { target: { value: '+1-555-0456' } });

    expect(mockOnPhoneUpdate).toHaveBeenCalledWith(0, {
      phone: '+1-555-0456',
      type: 'work',
      isPrimary: true,
    });
  });

  it('should display validation errors', () => {
    const propsWithErrors = {
      ...defaultProps,
      validation: {
        isValid: false,
        errors: {
          firstName: 'First name is required',
          lastName: 'Last name is required',
          emails: 'At least one email is required',
        },
        warnings: [],
      },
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
      validation: {
        isValid: true,
        errors: {
          firstName: '',
          lastName: '',
          emails: '',
        },
        warnings: ['LinkedIn URL format looks suspicious'],
      },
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

    expect(screen.getByRole('textbox', { name: /first name/i })).toHaveValue(
      ''
    );
    expect(screen.getByRole('textbox', { name: /last name/i })).toHaveValue('');
    expect(screen.getByRole('textbox', { name: /company/i })).toHaveValue('');
  });

  it('should show add buttons when no emails or phones exist', () => {
    const emptyFormData = {
      ...mockFormData,
      emails: [],
      phones: [],
    };

    render(<ContactFormFields {...defaultProps} formData={emptyFormData} />);

    expect(
      screen.getByRole('button', { name: /add email/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /add phone/i })
    ).toBeInTheDocument();
  });

  it('should handle multiple emails and phones', () => {
    const multipleContactsData = {
      ...mockFormData,
      emails: [
        { email: 'john@work.com', type: 'work', isPrimary: true },
        { email: 'john@personal.com', type: 'personal', isPrimary: false },
      ],
      phones: [
        { phone: '+1-555-0123', type: 'work', isPrimary: true },
        { phone: '+1-555-0456', type: 'mobile', isPrimary: false },
      ],
    };

    render(
      <ContactFormFields {...defaultProps} formData={multipleContactsData} />
    );

    expect(screen.getByDisplayValue('john@work.com')).toBeInTheDocument();
    expect(screen.getByDisplayValue('john@personal.com')).toBeInTheDocument();
    expect(screen.getByDisplayValue('+1-555-0123')).toBeInTheDocument();
    expect(screen.getByDisplayValue('+1-555-0456')).toBeInTheDocument();
  });
});
