import React from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { VirtualizedCompaniesTable } from '../VirtualizedCompaniesTable';

const meta: Meta<typeof VirtualizedCompaniesTable> = {
  title: 'Tables/VirtualizedCompaniesTable',
  component: VirtualizedCompaniesTable,
  parameters: {
    layout: 'fullscreen',
  },
  args: {
    isLoading: false,
    error: null,
  },
};

export default meta;
type Story = StoryObj<typeof VirtualizedCompaniesTable>;

const mockCompanies = [
  {
    id: 'co1',
    name: 'Attio Labs',
    domain: 'attio.com',
    industry: 'Software',
    sector: 'SaaS',
    contact_count: 12,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'co2',
    name: 'Stripe',
    domain: 'stripe.com',
    industry: 'Fintech',
    sector: 'Payments',
    contact_count: 48,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'co3',
    name: 'Unknown',
    domain: '',
    industry: '',
    sector: '',
    contact_count: 0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
];

export const Default: Story = {
  args: {
    companies: mockCompanies as any,
  },
};

export const Loading: Story = {
  args: {
    isLoading: true,
    companies: [],
  },
};

export const WithError: Story = {
  args: {
    error: 'Network error: failed to fetch companies',
    companies: [],
  },
};


