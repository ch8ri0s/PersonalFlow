// SPDX-License-Identifier: EUPL-1.2
export const generateAIResponse = (query: string): string => {
  const lowerQuery = query.toLowerCase();

  if (lowerQuery.includes('30 days') || lowerQuery.includes("haven't talked")) {
    return "I found 12 contacts you haven't communicated with in the last 30 days. Here are the top 5 based on relationship importance:\n\n• Sarah Johnson (ABC Corp) - Last contact: 35 days ago\n• Mark Chen (Tech Solutions) - Last contact: 42 days ago\n• Lisa Rodriguez (Innovation Labs) - Last contact: 28 days ago\n\nWould you like me to suggest personalized follow-up messages for any of these contacts?";
  }

  if (
    lowerQuery.includes('communication frequency') ||
    lowerQuery.includes('top clients')
  ) {
    return "Here's your communication frequency analysis with top clients:\n\n📈 **Most Active Relationships:**\n• John Smith (MegaCorp): 15 interactions/month\n• Emma Wilson (StartupXYZ): 12 interactions/month\n• David Kim (Enterprise Co): 8 interactions/month\n\n📊 **Average response time:** 4.2 hours\n📅 **Best engagement days:** Tuesday-Thursday\n\nYour communication pattern shows strong relationship maintenance!";
  }

  if (
    lowerQuery.includes('engagement scores') ||
    lowerQuery.includes('highest engagement')
  ) {
    return 'Companies with highest engagement scores:\n\n🏆 **Top Performers:**\n1. TechFlow Inc. (Score: 92/100) - 8 active contacts\n2. Innovation Hub (Score: 88/100) - 5 active contacts\n3. Digital Dynamics (Score: 85/100) - 12 active contacts\n\n📊 **Engagement factors:**\n• Regular meeting cadence\n• High email response rates\n• Multiple touchpoints per contact\n\nWould you like detailed analysis for any of these companies?';
  }

  return "I understand you're asking about your CRM data. While I'm still learning to process your specific query, I can help you with:\n\n• Contact and company analysis\n• Communication pattern insights\n• Follow-up recommendations\n• Relationship strength assessments\n\nCould you try rephrasing your question or select one of the suggested queries?";
};

export const generateFollowUpSuggestions = (query: string): string[] => {
  const lowerQuery = query.toLowerCase();

  if (lowerQuery.includes('30 days') || lowerQuery.includes('follow')) {
    return [
      'Draft follow-up messages for these contacts',
      'Set reminders for regular check-ins',
      'Show communication templates',
    ];
  }

  if (lowerQuery.includes('engagement') || lowerQuery.includes('scores')) {
    return [
      'How can I improve engagement scores?',
      'Show me declining relationships',
      'Generate engagement strategy recommendations',
    ];
  }

  return [
    'Show me more insights like this',
    'Generate a detailed report',
    'What actions should I take next?',
  ];
};
