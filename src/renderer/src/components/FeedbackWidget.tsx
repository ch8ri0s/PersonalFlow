// SPDX-License-Identifier: EUPL-1.2
import React, { useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { systemClient } from '../ipc/clients';

interface FeedbackWidgetProps {
  className?: string;
  'data-testid'?: string;
}

const FeedbackWidget: React.FC<FeedbackWidgetProps> = ({
  className = '',
  'data-testid': dataTestId,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  const handleFeedbackClick = () => {
    // Open the Google Form in a new window
    const feedbackUrl =
      'https://github.com/ch8ri0s/PersonalFlow/issues/new?template=alpha-feedback.md&labels=alpha-feedback';

    // Use Electron's shell to open external URL
    if (window.kg) {
      systemClient.openExternal({ url: feedbackUrl });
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
    <div
      // Story 87.5: right-6 measured from the LinkedIn column's left edge
      // while it is open (`--linkedin-column-inset`, 0px otherwise).
      className={`fixed bottom-6 right-[calc(var(--linkedin-column-inset,0px)+1.5rem)] z-50 ${className}`}
      data-testid={dataTestId || 'feedback-widget'}
    >
      {/* Expanded state - shows feedback options */}
      {isExpanded && (
        <div
          className="mb-3 mr-2 animate-in slide-in-from-bottom-2 duration-200"
          data-testid={
            dataTestId
              ? `${dataTestId}-expanded-panel`
              : 'feedback-widget-expanded-panel'
          }
        >
          <div
            className="bg-background rounded-lg shadow-lg border border-border p-4 min-w-[280px]"
            data-testid={
              dataTestId ? `${dataTestId}-card` : 'feedback-widget-card'
            }
          >
            <div
              className="flex items-center justify-between mb-3"
              data-testid={
                dataTestId ? `${dataTestId}-header` : 'feedback-widget-header'
              }
            >
              <h3
                className="text-sm font-semibold text-foreground"
                data-testid={
                  dataTestId ? `${dataTestId}-title` : 'feedback-widget-title'
                }
              >
                Share Your Feedback
              </h3>
              <button
                onClick={toggleExpanded}
                className="text-muted-foreground hover:text-foreground transition-colors"
                data-testid={
                  dataTestId
                    ? `${dataTestId}-close-button`
                    : 'feedback-widget-close-button'
                }
              >
                <X
                  size={16}
                  data-testid={
                    dataTestId
                      ? `${dataTestId}-close-icon`
                      : 'feedback-widget-close-icon'
                  }
                />
              </button>
            </div>
            <p
              className="text-xs text-muted-foreground mb-3"
              data-testid={
                dataTestId
                  ? `${dataTestId}-description`
                  : 'feedback-widget-description'
              }
            >
              Help us improve PersonalFLOW by sharing your thoughts and
              suggestions.
            </p>
            <button
              onClick={handleFeedbackClick}
              className="w-full bg-action-primary hover:bg-action-primary/90 text-action-primary-foreground text-sm font-medium py-2 px-3 rounded-md transition-colors duration-200 flex items-center justify-center gap-2"
              data-testid={
                dataTestId
                  ? `${dataTestId}-send-button`
                  : 'feedback-widget-send-button'
              }
            >
              <MessageCircle
                size={16}
                data-testid={
                  dataTestId
                    ? `${dataTestId}-send-icon`
                    : 'feedback-widget-send-icon'
                }
              />
              Send Feedback
            </button>
          </div>
        </div>
      )}

      {/* Floating action button */}
      <button
        onClick={isExpanded ? handleFeedbackClick : toggleExpanded}
        className="bg-action-primary hover:bg-action-primary/90 text-action-primary-foreground p-3 rounded-full shadow-lg hover:shadow-xl transition-all duration-200 group"
        title="Feedback"
        data-testid={dataTestId ? `${dataTestId}-fab` : 'feedback-widget-fab'}
      >
        <MessageCircle
          size={24}
          className={`transition-transform duration-200 ${
            isExpanded ? 'scale-110' : 'group-hover:scale-110'
          }`}
          data-testid={
            dataTestId ? `${dataTestId}-fab-icon` : 'feedback-widget-fab-icon'
          }
        />
      </button>
    </div>
  );
};

export default FeedbackWidget;
