import React from 'react';
import {
  Send,
  Bot,
  User,
  Lightbulb,
  TrendingUp,
  Users,
  Calendar,
} from 'lucide-react';

interface ChatMessage {
  id: string;
  type: 'user' | 'assistant';
  content: string;
  timestamp: Date;
  suggestions?: string[];
}

interface AIContextualChatProps {
  currentPage: string;
  selectedData?: any;
}

const AIContextualChat: React.FC<AIContextualChatProps> = ({
  currentPage,
  selectedData,
}) => {
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [inputValue, setInputValue] = React.useState('');
  const [isLoading, setIsLoading] = React.useState(false);
  const messagesEndRef = React.useRef<HTMLDivElement>(null);

  // Suggested queries based on current page
  const getSuggestedQueries = () => {
    switch (currentPage) {
      case 'dashboard':
      case 'home':
        return [
          "Show me contacts I haven't talked to in 30 days",
          "What's my communication frequency with top clients?",
          'Which companies have the highest engagement scores?',
          "Generate a report of this month's activities",
          'Who should I follow up with this week?',
          'Show me trending conversation topics',
        ];
      case 'contacts':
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
      case 'companies':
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
      default:
        return [
          'What can you help me with?',
          'Show me recent activities',
          'Generate insights about my data',
        ];
    }
  };

  const suggestedQueries = getSuggestedQueries();

  // Initialize chat with welcome message
  React.useEffect(() => {
    if (messages.length === 0) {
      const welcomeMessage: ChatMessage = {
        id: '1',
        type: 'assistant',
        content: getWelcomeMessage(),
        timestamp: new Date(),
        suggestions: suggestedQueries.slice(0, 3),
      };
      setMessages([welcomeMessage]);
    }
  }, [currentPage]);

  const getWelcomeMessage = () => {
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

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  React.useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSendMessage = async () => {
    if (!inputValue.trim() || isLoading) return;

    const userMessage: ChatMessage = {
      id: Date.now().toString(),
      type: 'user',
      content: inputValue,
      timestamp: new Date(),
    };

    setMessages((prev) => [...prev, userMessage]);
    setInputValue('');
    setIsLoading(true);

    // Simulate AI response (replace with actual AI integration)
    setTimeout(() => {
      const aiResponse: ChatMessage = {
        id: (Date.now() + 1).toString(),
        type: 'assistant',
        content: generateAIResponse(inputValue),
        timestamp: new Date(),
        suggestions: generateFollowUpSuggestions(inputValue),
      };
      setMessages((prev) => [...prev, aiResponse]);
      setIsLoading(false);
    }, 1500);
  };

  const generateAIResponse = (query: string): string => {
    // Mock AI responses based on query patterns
    const lowerQuery = query.toLowerCase();

    if (
      lowerQuery.includes('30 days') ||
      lowerQuery.includes("haven't talked")
    ) {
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

  const generateFollowUpSuggestions = (query: string): string[] => {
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

  const handleSuggestionClick = (suggestion: string) => {
    setInputValue(suggestion);
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  return (
    <div className="flex-1 flex flex-col">
      {/* Chat Messages */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`flex ${message.type === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`flex max-w-xs lg:max-w-md ${message.type === 'user' ? 'flex-row-reverse' : 'flex-row'} space-x-2`}
            >
              <div className="flex-shrink-0">
                {message.type === 'user' ? (
                  <div className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--color-brand-600)]">
                    <User className="w-4 h-4 text-white" />
                  </div>
                ) : (
                  <div className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--color-gray-200)] dark:bg-[var(--color-gray-700)]">
                    <Bot className="w-4 h-4 text-[var(--color-gray-700)] dark:text-[var(--color-gray-200)]" />
                  </div>
                )}
              </div>

              <div
                className={`flex flex-col ${message.type === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`rounded-md px-3 py-2 text-sm ${
                    message.type === 'user'
                      ? 'bg-[var(--color-brand-100)] text-[var(--color-brand-800)] dark:bg-[var(--color-brand-900)]/30 dark:text-[var(--color-brand-200)]'
                      : 'bg-[var(--surface-default)] text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]'
                  }`}
                >
                  <div className="whitespace-pre-wrap">{message.content}</div>
                </div>

                <span className="text-xs text-[var(--color-gray-500)] dark:text-[var(--color-gray-400)] mt-1">
                  {message.timestamp.toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>

                {/* Suggestions */}
                {message.suggestions && message.suggestions.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {message.suggestions.map((suggestion, index) => (
                      <button
                        key={index}
                        onClick={() => handleSuggestionClick(suggestion)}
                        className="block text-xs text-[var(--color-brand-700)] dark:text-[var(--color-brand-300)] hover:text-[var(--color-brand-800)] dark:hover:text-[var(--color-brand-200)] bg-[var(--color-brand-50)] dark:bg-[var(--color-brand-900)]/20 px-2 py-1 rounded-md hover:bg-[var(--color-brand-100)] dark:hover:bg-[var(--color-brand-900)]/40 transition-colors text-left"
                      >
                        <Lightbulb className="w-3 h-3 inline mr-1" />
                        {suggestion}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ))}

        {isLoading && (
          <div className="flex justify-start">
            <div className="flex space-x-2">
              <div className="w-8 h-8 rounded-full flex items-center justify-center bg-[var(--color-gray-200)] dark:bg-[var(--color-gray-700)]">
                <Bot className="w-4 h-4 text-[var(--color-gray-700)] dark:text-[var(--color-gray-200)]" />
              </div>
              <div className="bg-[var(--surface-default)] rounded-md px-3 py-2">
                <div className="flex space-x-1">
                  <div
                    className="w-2 h-2 rounded-full animate-bounce bg-[var(--color-gray-400)]"
                    style={{ animationDelay: '0ms' }}
                  ></div>
                  <div
                    className="w-2 h-2 rounded-full animate-bounce bg-[var(--color-gray-400)]"
                    style={{ animationDelay: '150ms' }}
                  ></div>
                  <div
                    className="w-2 h-2 rounded-full animate-bounce bg-[var(--color-gray-400)]"
                    style={{ animationDelay: '300ms' }}
                  ></div>
                </div>
              </div>
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Quick Actions (Dashboard Mode) */}
      {(currentPage === 'dashboard' || currentPage === 'home') && (
        <div className="flex-shrink-0 p-3">
          <div className="grid grid-cols-2 gap-2">
            <button
              onClick={() =>
                handleSuggestionClick(
                  "Show me contacts I haven't talked to in 30 days"
                )
              }
              className="flex items-center space-x-2 p-2 text-xs bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/30 rounded-md transition-colors"
            >
              <Users className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>Follow-ups</span>
            </button>
            <button
              onClick={() =>
                handleSuggestionClick(
                  "What's my communication frequency with top clients?"
                )
              }
              className="flex items-center space-x-2 p-2 text-xs bg-blue-50 dark:bg-blue-900/20 hover:bg-blue-100 dark:hover:bg-blue-900/30 rounded-md transition-colors"
            >
              <TrendingUp className="w-4 h-4 text-green-600 dark:text-green-400" />
              <span>Analytics</span>
            </button>
          </div>
        </div>
      )}

      {/* Input Area */}
      <div className="flex-shrink-0 p-4">
        <div className="flex space-x-2">
          <input
            type="text"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder="Ask me anything about your CRM data..."
            className="flex-1 px-3 py-2 border border-[var(--color-gray-300)] dark:border-[var(--color-gray-700)] rounded-md focus:outline-none focus:ring-2 focus:ring-[var(--color-brand-600)] focus:border-[var(--color-brand-600)] bg-[var(--surface-default)] text-[var(--color-gray-900)] dark:text-[var(--color-gray-100)]"
            disabled={isLoading}
          />
          <button
            onClick={handleSendMessage}
            disabled={!inputValue.trim() || isLoading}
            className="px-3 py-2 bg-[var(--color-brand-600)] hover:bg-[var(--color-brand-700)] disabled:bg-[var(--color-gray-300)] dark:disabled:bg-[var(--color-gray-600)] text-white rounded-md transition-colors disabled:cursor-not-allowed"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default AIContextualChat;
