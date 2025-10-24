import type { Meta, StoryObj } from '@storybook/react-vite';
import { MemoryRouter } from 'react-router-dom';
import { ContactDetailHeader } from '../ContactDetailHeader';
import type { Contact } from '../../../types/contacts';

const mockContact: Contact = {
  id: '1',
  firstName: 'John',
  lastName: 'Doe',
  email: 'john.doe@example.com',
  phone: '+1234567890',
  companyId: 'comp-1',
  company: 'Acme Corp',
  jobTitle: 'Software Engineer',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  tags: ['engineering', 'key-contact'],
};

const meta: Meta<typeof ContactDetailHeader> = {
  title: 'Components/ContactDetail/ContactDetailHeader',
  component: ContactDetailHeader,
  decorators: [
    (Story) => (
      <MemoryRouter>
        <Story />
      </MemoryRouter>
    ),
  ],
  parameters: {
    layout: 'fullscreen',
  },
  args: {
    contact: mockContact,
    currentContactIndex: 5,
    totalContacts: 20,
    isNavigationDisabled: false,
  },
};

export default meta;

type Story = StoryObj<typeof ContactDetailHeader>;

export const Default: Story = {};

export const FirstContact: Story = {
  args: {
    currentContactIndex: 0,
    totalContacts: 20,
  },
};

export const LastContact: Story = {
  args: {
    currentContactIndex: 19,
    totalContacts: 20,
  },
};

export const SingleContact: Story = {
  args: {
    currentContactIndex: 0,
    totalContacts: 1,
  },
};

export const NavigationDisabled: Story = {
  args: {
    isNavigationDisabled: true,
  },
};

export const ContactWithoutFullName: Story = {
  args: {
    contact: {
      ...mockContact,
      firstName: '',
      lastName: 'Smith',
    },
  },
};

export const UnnamedContact: Story = {
  args: {
    contact: {
      ...mockContact,
      firstName: '',
      lastName: '',
    },
  },
};

export const NotInList: Story = {
  args: {
    currentContactIndex: -1,
    totalContacts: 0,
  },
};
