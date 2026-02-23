// SPDX-License-Identifier: EUPL-1.2
import type { Meta, StoryObj } from '@storybook/react-vite';
import { VirtualizedContactTable } from '../VirtualizedContactTable';

const meta: Meta<typeof VirtualizedContactTable> = {
  title: 'Tables/VirtualizedContactTable',
  component: VirtualizedContactTable,
  parameters: {
    layout: 'fullscreen',
  },
  args: {
    isLoading: false,
    error: null,
  },
};

export default meta;
type Story = StoryObj<typeof VirtualizedContactTable>;

const mockContacts = [
  {
    id: 'c1',
    first_name: 'Ava',
    last_name: 'Martin',
    email: 'ava@example.com',
    phone: '+1 555-0101',
    company: 'Attio Labs',
    job_title: 'Product Manager',
    emails: [{ email: 'ava@example.com', is_primary: true }],
    phones: [{ phone: '+1 555-0101', is_primary: true }],
    tags: ['vip', 'beta'],
    created_at: new Date().toISOString(),
  },
  {
    id: 'c2',
    first_name: 'Liam',
    last_name: 'Khan',
    email: 'liam@stripe.dev',
    phone: '',
    company: 'Stripe',
    job_title: 'Engineer',
    emails: [{ email: 'liam@stripe.dev', is_primary: true }],
    phones: [],
    tags: ['internal'],
    created_at: new Date(Date.now() - 86400000).toISOString(),
  },
  {
    id: 'c3',
    first_name: 'Zoé',
    last_name: 'Durand',
    email: '',
    phone: '+33 1 23 45 67 89',
    company: '',
    job_title: '',
    emails: [],
    phones: [{ phone: '+33 1 23 45 67 89', is_primary: true }],
    tags: [],
    created_at: new Date(Date.now() - 2 * 86400000).toISOString(),
  },
];

export const Default: Story = {
  args: {
    contacts: mockContacts as any,
  },
};

export const Loading: Story = {
  args: {
    isLoading: true,
    contacts: [],
  },
};

export const WithError: Story = {
  args: {
    error: 'Network error: failed to fetch contacts',
    contacts: [],
  },
};
