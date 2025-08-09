import React from 'react';
import { render, screen } from '@testing-library/react';
import { BrowserRouter } from 'react-router-dom';
import { ContactDetailHeader } from '../ContactDetailHeader';
import type { Contact } from '../../../types/contacts';

// Mock react-router-dom Link
jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  Link: ({ to, children, ...props }: any) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));

describe('ContactDetailHeader', () => {
  const mockContact: Contact = {
    id: 'test-id',
    first_name: 'John',
    last_name: 'Doe',
    company: 'Test Company',
    title: 'Software Engineer',
    user_id: 'user-123',
    created_at: '2023-01-01T00:00:00Z',
    updated_at: '2023-01-01T00:00:00Z',
  } as any;

  const renderWithRouter = (component: React.ReactNode) => {
    return render(<BrowserRouter>{component}</BrowserRouter>);
  };

  it('should render contact name', () => {
    renderWithRouter(<ContactDetailHeader contact={mockContact} />);

    expect(screen.getByText('John Doe')).toBeInTheDocument();
  });

  it('should render company and title when available', () => {
    renderWithRouter(<ContactDetailHeader contact={mockContact} />);

    expect(screen.getByText('Software Engineer')).toBeInTheDocument();
    expect(screen.getByText('Test Company')).toBeInTheDocument();
  });

  it('should render back to contacts link', () => {
    renderWithRouter(<ContactDetailHeader contact={mockContact} />);

    const backLink = screen.getByRole('link', { name: /back to contacts/i });
    expect(backLink).toBeInTheDocument();
    expect(backLink).toHaveAttribute('href', '/contacts');
  });

  it('should handle contact with only first name', () => {
    const contactWithFirstNameOnly: Contact = {
      ...mockContact,
      first_name: 'John',
      last_name: undefined,
    } as any;

    renderWithRouter(
      <ContactDetailHeader contact={contactWithFirstNameOnly} />
    );

    expect(screen.getByText('John')).toBeInTheDocument();
  });

  it('should handle contact with only last name', () => {
    const contactWithLastNameOnly: Contact = {
      ...mockContact,
      first_name: undefined,
      last_name: 'Doe',
    } as any;

    renderWithRouter(<ContactDetailHeader contact={contactWithLastNameOnly} />);

    expect(screen.getByText('Doe')).toBeInTheDocument();
  });

  it('should handle contact without company', () => {
    const contactWithoutCompany: Contact = {
      ...mockContact,
      company: undefined,
    } as any;

    renderWithRouter(<ContactDetailHeader contact={contactWithoutCompany} />);

    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('Software Engineer')).toBeInTheDocument();
    expect(screen.queryByText('Test Company')).not.toBeInTheDocument();
  });

  it('should handle contact without title', () => {
    const contactWithoutTitle: Contact = {
      ...mockContact,
      title: undefined,
    } as any;

    renderWithRouter(<ContactDetailHeader contact={contactWithoutTitle} />);

    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.getByText('Test Company')).toBeInTheDocument();
    expect(screen.queryByText('Software Engineer')).not.toBeInTheDocument();
  });

  it('should handle contact without company and title', () => {
    const minimalContact: Contact = {
      ...mockContact,
      company: undefined,
      title: undefined,
    } as any;

    renderWithRouter(<ContactDetailHeader contact={minimalContact} />);

    expect(screen.getByText('John Doe')).toBeInTheDocument();
    expect(screen.queryByText('Test Company')).not.toBeInTheDocument();
    expect(screen.queryByText('Software Engineer')).not.toBeInTheDocument();
  });

  it('should show fallback text for contact without name', () => {
    const contactWithoutName: Contact = {
      ...mockContact,
      first_name: undefined,
      last_name: undefined,
    } as any;

    renderWithRouter(<ContactDetailHeader contact={contactWithoutName} />);

    expect(screen.getByText('Unknown Contact')).toBeInTheDocument();
  });

  it('should have proper heading hierarchy', () => {
    renderWithRouter(<ContactDetailHeader contact={mockContact} />);

    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('John Doe');
  });

  it('should display company and title with proper styling', () => {
    renderWithRouter(<ContactDetailHeader contact={mockContact} />);

    const companyElement = screen.getByText('Test Company');
    const titleElement = screen.getByText('Software Engineer');

    // Check that they are rendered as separate elements
    expect(companyElement).toBeInTheDocument();
    expect(titleElement).toBeInTheDocument();
  });

  it('should render avatar placeholder when no avatar is provided', () => {
    renderWithRouter(<ContactDetailHeader contact={mockContact} />);

    // Look for avatar initials or placeholder
    const avatarElement = screen.getByText('JD'); // Initials
    expect(avatarElement).toBeInTheDocument();
  });

  it('should handle empty string names', () => {
    const contactWithEmptyNames: Contact = {
      ...mockContact,
      first_name: '',
      last_name: '',
    } as any;

    renderWithRouter(<ContactDetailHeader contact={contactWithEmptyNames} />);

    expect(screen.getByText('Unknown Contact')).toBeInTheDocument();
  });

  it('should trim whitespace in names', () => {
    const contactWithWhitespace: Contact = {
      ...mockContact,
      first_name: '  John  ',
      last_name: '  Doe  ',
    } as any;

    renderWithRouter(<ContactDetailHeader contact={contactWithWhitespace} />);

    expect(screen.getByText('John Doe')).toBeInTheDocument();
  });
});
