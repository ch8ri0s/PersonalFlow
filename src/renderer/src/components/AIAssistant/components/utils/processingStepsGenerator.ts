// SPDX-License-Identifier: EUPL-1.2
import { Search, Mail, Users, TrendingUp, Globe } from 'lucide-react';

interface ProcessingStep {
  id: string;
  name: string;
  description: string;
  status: 'pending' | 'running' | 'completed' | 'error';
  progress?: number;
  confidence?: number;
  details?: string[];
  icon: any;
}

export const generateContactSteps = (): ProcessingStep[] => [
  {
    id: 'profile-analysis',
    name: 'Profile Analysis',
    description: 'Analyzing contact information and social profiles',
    status: 'completed' as const,
    progress: 100,
    confidence: 92,
    details: [
      'LinkedIn profile found',
      'Email verified',
      'Phone number validated',
    ],
    icon: Search,
  },
  {
    id: 'communication-history',
    name: 'Communication History',
    description: 'Reviewing email and meeting interactions',
    status: 'running' as const,
    progress: 65,
    confidence: 88,
    details: [
      '12 emails analyzed',
      '3 meetings found',
      'Sentiment analysis in progress',
    ],
    icon: Mail,
  },
  {
    id: 'relationship-mapping',
    name: 'Relationship Mapping',
    description: 'Identifying connections and network relationships',
    status: 'pending' as const,
    progress: 0,
    details: ['Waiting for communication analysis'],
    icon: Users,
  },
  {
    id: 'engagement-scoring',
    name: 'Engagement Scoring',
    description: 'Calculating relationship strength and next best actions',
    status: 'pending' as const,
    progress: 0,
    details: ['Requires relationship data'],
    icon: TrendingUp,
  },
];

export const generateCompanySteps = (): ProcessingStep[] => [
  {
    id: 'company-research',
    name: 'Company Research',
    description: 'Gathering public company information',
    status: 'completed' as const,
    progress: 100,
    confidence: 95,
    details: [
      'Website analyzed',
      'Financial data retrieved',
      'News articles processed',
    ],
    icon: Globe,
  },
  {
    id: 'contact-aggregation',
    name: 'Contact Aggregation',
    description: 'Identifying all related contacts',
    status: 'completed' as const,
    progress: 100,
    confidence: 87,
    details: [
      '5 contacts found',
      'Org chart analyzed',
      'Decision makers identified',
    ],
    icon: Users,
  },
  {
    id: 'opportunity-analysis',
    name: 'Opportunity Analysis',
    description: 'Assessing business potential and engagement opportunities',
    status: 'running' as const,
    progress: 45,
    confidence: 76,
    details: ['Market analysis 45% complete', 'Competitive landscape review'],
    icon: TrendingUp,
  },
];

export const generateProcessingSteps = (
  currentPage: string
): ProcessingStep[] => {
  switch (currentPage) {
    case 'contacts':
      return generateContactSteps();
    case 'companies':
      return generateCompanySteps();
    default:
      return [];
  }
};
