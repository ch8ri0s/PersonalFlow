import React, { useState } from 'react';
import { MessageCircle, X } from 'lucide-react';

interface FeedbackWidgetProps {
  className?: string;
}

const FeedbackWidget: React.FC<FeedbackWidgetProps> = ({ className = '' }) => {
  const [isExpanded, setIsExpanded] = useState(false);

  const handleFeedbackClick = () => {
    // Open the Google Form in a new window
    const feedbackUrl = 'https://docs.google.com/forms/d/e/1FAIpQLSdGH4JR-qvGiI7XwknoExlcSPekgzukDWcWepsSufoADbIftQ/viewform?usp=header';
    
    // Use Electron's shell to open external URL
    if (window.api) {
      window.api.invoke('open-external-url', feedbackUrl);
    } else {
      // Fallback for web version
      window.open(feedbackUrl, '_blank', 'width=800,height=600');
    }
    
    setIsExpanded(false);
  };

  const toggleExpanded = () => {
    setIsExpanded(!isExpanded);
  };

  return (
    <div className={`fixed bottom-6 right-6 z-50 ${className}`}>
      {/* Expanded state - shows feedback options */}
      {isExpanded && (
        <div className="mb-3 mr-2 animate-in slide-in-from-bottom-2 duration-200">
          <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg border border-gray-200 dark:border-gray-600 p-4 min-w-[280px]">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white">
                Share Your Feedback
              </h3>
              <button
                onClick={toggleExpanded}
                className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-xs text-gray-600 dark:text-gray-300 mb-3">
              Help us improve PersonalFlow CRM by sharing your thoughts and suggestions.
            </p>
            <button
              onClick={handleFeedbackClick}
              className="w-full bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium py-2 px-3 rounded-md transition-colors duration-200 flex items-center justify-center gap-2"
            >
              <MessageCircle size={16} />
              Send Feedback
            </button>
          </div>
        </div>
      )}

      {/* Floating action button */}
      <button
        onClick={isExpanded ? handleFeedbackClick : toggleExpanded}
        className="bg-brand-600 hover:bg-brand-700 text-white p-3 rounded-full shadow-lg hover:shadow-xl transition-all duration-200 group"
        title="Feedback"
      >
        <MessageCircle 
          size={24} 
          className={`transition-transform duration-200 ${
            isExpanded ? 'scale-110' : 'group-hover:scale-110'
          }`} 
        />
      </button>
    </div>
  );
};

export default FeedbackWidget; 