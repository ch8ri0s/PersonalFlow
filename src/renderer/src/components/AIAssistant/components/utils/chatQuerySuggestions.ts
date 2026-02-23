// SPDX-License-Identifier: EUPL-1.2
export const getSuggestedQueries = (
  currentPage: string,
  selectedData?: any
): string[] => {
  switch (currentPage) {
    case 'dashboard':
    case 'home':
      return getDashboardQueries();
    case 'contacts':
      return getContactQueries(selectedData);
    case 'companies':
      return getCompanyQueries(selectedData);
    default:
      return getDefaultQueries();
  }
};

const getDashboardQueries = (): string[] => [
  "Show me contacts I haven't talked to in 30 days",
  "What's my communication frequency with top clients?",
  'Which companies have the highest engagement scores?',
  "Generate a report of this month's activities",
  'Who should I follow up with this week?',
  'Show me trending conversation topics',
];

const getContactQueries = (selectedData?: any): string[] => {
  if (selectedData) {
    return [
      `What's the communication history with ${selectedData.name}?`,
      `Analyze the relationship strength with this contact`,
      `When should I follow up with ${selectedData.name}?`,
      `Find similar contacts to ${selectedData.name}`,
    ];
  }
  return [
    'Show me contacts with high engagement potential',
    'Find contacts who need follow-up',
    'Analyze contact communication patterns',
  ];
};

const getCompanyQueries = (selectedData?: any): string[] => {
  if (selectedData) {
    return [
      `Analyze ${selectedData.name}'s engagement potential`,
      `Show all contacts at ${selectedData.name}`,
      `What's the relationship status with this company?`,
    ];
  }
  return [
    'Show companies with highest potential',
    'Find companies needing attention',
    'Analyze company relationship strengths',
  ];
};

const getDefaultQueries = (): string[] => [
  'What can you help me with?',
  'Show me recent activities',
  'Generate insights about my data',
];

export const getWelcomeMessage = (
  currentPage: string,
  selectedData?: any
): string => {
  switch (currentPage) {
    case 'dashboard':
    case 'home':
      return "Hi! I'm your AI data assistant. I can help you explore your CRM data, generate insights, and suggest next actions. What would you like to know about your contacts and companies?";
    case 'contacts':
      return selectedData
        ? `I'm analyzing ${selectedData.name}. Ask me about their communication history, relationship strength, or next best actions.`
        : 'I can help you analyze contacts, find engagement opportunities, and suggest follow-up actions. Select a contact or ask me about your contact database.';
    case 'companies':
      return selectedData
        ? `I'm ready to analyze ${selectedData.name}. Ask me about their contacts, engagement potential, or relationship status.`
        : 'I can help you analyze companies, assess business potential, and identify key contacts. Select a company or ask me about your company database.';
    default:
      return "Hello! I'm your AI assistant. How can I help you today?";
  }
};
