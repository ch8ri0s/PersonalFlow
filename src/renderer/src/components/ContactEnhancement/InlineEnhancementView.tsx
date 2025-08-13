import React, { useState, useEffect } from 'react';
import {
  CheckCircle,
  XCircle,
  ExternalLink,
  Loader2,
  RefreshCw,
  Globe,
  Building,
  Shield,
  AlertCircle,
} from 'lucide-react';
import {
  Button,
  Badge,
  Card,
  CardContent,
  Alert,
  AlertDescription,
} from '../../ui';
import { Contact } from '../../types/contacts';

interface FieldSuggestion {
  field: string;
  currentValue: string | null;
  suggestedValue: string | null;
  confidence: number;
  source: 'google' | 'linkedin' | 'ai';
  reasoning?: string;
}

interface EnhancementData {
  suggestions: FieldSuggestion[];
  sources: string[];
  confidence: number;
  rawOutput?: string;
}

interface InlineEnhancementViewProps {
  contact: Contact;
  onApplyChanges: (changes: Record<string, any>) => void;
  onCancel: () => void;
}

const InlineEnhancementView: React.FC<InlineEnhancementViewProps> = ({
  contact,
  onApplyChanges,
  onCancel,
}) => {
  const [enhancementData, setEnhancementData] =
    useState<EnhancementData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [acceptedFields, setAcceptedFields] = useState<Set<string>>(new Set());
  const [rejectedFields, setRejectedFields] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (contact) {
      enhanceContact();
    }
  }, [contact]);

  const enhanceContact = async () => {
    setLoading(true);
    setError(null);

    try {
      // Call the public LinkedIn enhancement service
      const result = await window.api.publicLinkedIn.enhanceContact(contact);

      if (result && result.success && result.data) {
        // Transform LinkedIn data to field suggestions
        const linkedInData = result.data;
        const suggestions: FieldSuggestion[] = [];

        // Map LinkedIn fields to contact fields with validation
        const fieldMappings = [
          {
            linkedInPath: 'headline',
            contactField: 'job_title',
            label: 'Job Title',
            validator: (value: any) =>
              typeof value === 'string' && value.trim().length > 0,
          },
          {
            linkedInPath: 'company.name',
            contactField: 'company',
            label: 'Company',
            validator: (value: any) =>
              typeof value === 'string' && value.trim().length > 0,
          },
          {
            linkedInPath: 'location.name',
            contactField: 'location',
            label: 'Location',
            validator: (value: any) =>
              typeof value === 'string' && value.trim().length > 0,
          },
          {
            linkedInPath: 'profileUrl',
            contactField: 'linkedin',
            label: 'LinkedIn URL',
            validator: (value: any) =>
              typeof value === 'string' && value.includes('linkedin.com'),
          },
        ];

        // Helper function to get nested object values
        const getNestedValue = (obj: any, path: string): any => {
          return path.split('.').reduce((current, key) => current?.[key], obj);
        };

        fieldMappings.forEach((mapping) => {
          const suggestedValue = getNestedValue(
            linkedInData,
            mapping.linkedInPath
          );
          const currentValue = contact[
            mapping.contactField as keyof Contact
          ] as string | null;

          if (
            mapping.validator(suggestedValue) &&
            suggestedValue !== currentValue
          ) {
            suggestions.push({
              field: mapping.contactField,
              currentValue: currentValue || null,
              suggestedValue: suggestedValue,
              confidence: 0.85, // LinkedIn data has high confidence
              source: 'linkedin',
              reasoning: `Found on LinkedIn profile: ${mapping.label.toLowerCase()}`,
            });
          }
        });

        setEnhancementData({
          suggestions,
          sources: ['LinkedIn'],
          confidence: 0.85,
          rawOutput: JSON.stringify(linkedInData, null, 2),
        });

        if (suggestions.length === 0) {
          setError('No new information found on LinkedIn profile');
        }
      } else {
        setError(result?.message || 'Failed to enhance contact');
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to enhance contact'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleAcceptField = (fieldName: string) => {
    setAcceptedFields((prev) => new Set([...prev, fieldName]));
    setRejectedFields((prev) => {
      const updated = new Set(prev);
      updated.delete(fieldName);
      return updated;
    });
  };

  const handleRejectField = (fieldName: string) => {
    setRejectedFields((prev) => new Set([...prev, fieldName]));
    setAcceptedFields((prev) => {
      const updated = new Set(prev);
      updated.delete(fieldName);
      return updated;
    });
  };

  const handleApplyChanges = () => {
    if (!enhancementData) return;

    const changes: Record<string, any> = {};
    enhancementData.suggestions.forEach((suggestion) => {
      if (acceptedFields.has(suggestion.field)) {
        changes[suggestion.field] = suggestion.suggestedValue;
      }
    });

    onApplyChanges(changes);
  };

  const getSourceIcon = (source: string) => {
    switch (source) {
      case 'linkedin':
        return <Building className="w-3 h-3" />;
      case 'google':
        return <Globe className="w-3 h-3" />;
      default:
        return <Shield className="w-3 h-3" />;
    }
  };

  const getSourceColor = (source: string) => {
    switch (source) {
      case 'linkedin':
        return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200';
      case 'google':
        return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
      default:
        return 'bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200';
    }
  };

  const getConfidenceColor = (confidence: number) => {
    if (confidence >= 0.8) return 'text-green-600 dark:text-green-400';
    if (confidence >= 0.6) return 'text-yellow-600 dark:text-yellow-400';
    return 'text-red-600 dark:text-red-400';
  };

  const formatFieldName = (fieldName: string) => {
    return fieldName
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (l) => l.toUpperCase());
  };

  if (loading) {
    return (
      <Card className="mb-6">
        <CardContent className="p-6">
          <div className="flex items-center justify-center space-x-3">
            <Loader2 className="w-5 h-5 animate-spin text-blue-600" />
            <span className="text-gray-600 dark:text-gray-400">
              Searching Google and LinkedIn for profile data...
            </span>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Alert className="mb-6 border-red-200 bg-red-50 dark:bg-red-950">
        <AlertCircle className="w-4 h-4 text-red-600" />
        <AlertDescription className="text-red-700 dark:text-red-300">
          {error}
          <Button
            onClick={enhanceContact}
            variant="ghost"
            size="sm"
            className="ml-2 h-auto p-0 text-red-700 dark:text-red-300 underline"
          >
            Try again
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  if (!enhancementData || enhancementData.suggestions.length === 0) {
    return (
      <Card className="mb-6">
        <CardContent className="p-6 text-center">
          <CheckCircle className="w-8 h-8 mx-auto mb-2 text-gray-400" />
          <p className="text-gray-600 dark:text-gray-400">
            No additional profile data found. Contact information appears
            complete.
          </p>
          <Button
            onClick={onCancel}
            variant="outline"
            size="sm"
            className="mt-3"
          >
            Close
          </Button>
        </CardContent>
      </Card>
    );
  }

  const hasAcceptedChanges = acceptedFields.size > 0;

  return (
    <Card className="mb-6 border-blue-200 bg-blue-50 dark:bg-blue-950 dark:border-blue-800">
      <CardContent className="p-6">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
              Profile Enhancement Suggestions
            </h3>
            <div className="flex items-center space-x-2 mt-1">
              <Badge className={getSourceColor('ai')}>
                <Shield className="w-3 h-3 mr-1" />
                {Math.round(enhancementData.confidence * 100)}% confidence
              </Badge>
              {enhancementData.sources.map((source) => (
                <Badge
                  key={source}
                  className={getSourceColor(source.toLowerCase())}
                >
                  {getSourceIcon(source.toLowerCase())}
                  <span className="ml-1">{source}</span>
                </Badge>
              ))}
            </div>
          </div>
          <Button
            onClick={enhanceContact}
            variant="ghost"
            size="sm"
            className="text-gray-500 hover:text-gray-700"
          >
            <RefreshCw className="w-4 h-4" />
          </Button>
        </div>

        {/* Field Suggestions */}
        <div className="space-y-4 mb-6">
          {enhancementData.suggestions.map((suggestion, index) => {
            const isAccepted = acceptedFields.has(suggestion.field);
            const isRejected = rejectedFields.has(suggestion.field);

            return (
              <div
                key={`${suggestion.field}-${index}`}
                className={`
                  border rounded-lg p-4 transition-colors
                  ${
                    isAccepted
                      ? 'border-green-300 bg-green-50 dark:bg-green-950 dark:border-green-700'
                      : isRejected
                        ? 'border-red-300 bg-red-50 dark:bg-red-950 dark:border-red-700'
                        : 'border-gray-200 bg-white dark:bg-gray-800 dark:border-gray-700'
                  }
                `}
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center space-x-2">
                    <span className="font-medium text-gray-900 dark:text-gray-100">
                      {formatFieldName(suggestion.field)}
                    </span>
                    <Badge className={getSourceColor(suggestion.source)}>
                      {getSourceIcon(suggestion.source)}
                      <span className="ml-1 capitalize">
                        {suggestion.source}
                      </span>
                    </Badge>
                    <span
                      className={`text-xs font-medium ${getConfidenceColor(suggestion.confidence)}`}
                    >
                      {Math.round(suggestion.confidence * 100)}%
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 mb-3">
                  <div>
                    <span className="text-xs font-medium text-gray-500 dark:text-gray-400 block mb-1">
                      Current
                    </span>
                    <div className="p-2 bg-gray-100 dark:bg-gray-700 rounded text-sm">
                      {suggestion.currentValue || (
                        <em className="text-gray-400">Not set</em>
                      )}
                    </div>
                  </div>
                  <div>
                    <span className="text-xs font-medium text-gray-500 dark:text-gray-400 block mb-1">
                      Suggested
                    </span>
                    <div className="p-2 bg-blue-100 dark:bg-blue-800 rounded text-sm">
                      {suggestion.suggestedValue}
                    </div>
                  </div>
                </div>

                {suggestion.reasoning && (
                  <p className="text-xs text-gray-600 dark:text-gray-400 mb-3">
                    {suggestion.reasoning}
                  </p>
                )}

                {!isAccepted && !isRejected && (
                  <div className="flex space-x-2">
                    <Button
                      onClick={() => handleAcceptField(suggestion.field)}
                      size="sm"
                      className="bg-green-600 hover:bg-green-700 text-white"
                    >
                      <CheckCircle className="w-4 h-4 mr-1" />
                      Accept
                    </Button>
                    <Button
                      onClick={() => handleRejectField(suggestion.field)}
                      variant="outline"
                      size="sm"
                    >
                      <XCircle className="w-4 h-4 mr-1" />
                      Reject
                    </Button>
                  </div>
                )}

                {isAccepted && (
                  <div className="flex items-center space-x-2 text-green-700 dark:text-green-300">
                    <CheckCircle className="w-4 h-4" />
                    <span className="text-sm font-medium">Accepted</span>
                    <Button
                      onClick={() => handleRejectField(suggestion.field)}
                      variant="ghost"
                      size="sm"
                      className="h-auto p-0 text-green-700 dark:text-green-300"
                    >
                      Undo
                    </Button>
                  </div>
                )}

                {isRejected && (
                  <div className="flex items-center space-x-2 text-red-700 dark:text-red-300">
                    <XCircle className="w-4 h-4" />
                    <span className="text-sm font-medium">Rejected</span>
                    <Button
                      onClick={() => handleAcceptField(suggestion.field)}
                      variant="ghost"
                      size="sm"
                      className="h-auto p-0 text-red-700 dark:text-red-300"
                    >
                      Undo
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between pt-4 border-t border-gray-200 dark:border-gray-700">
          <Button onClick={onCancel} variant="outline">
            Cancel
          </Button>
          <div className="flex space-x-2">
            <Button
              onClick={() => {
                // Accept all suggestions
                const allFields = new Set(
                  enhancementData.suggestions.map((s) => s.field)
                );
                setAcceptedFields(allFields);
                setRejectedFields(new Set());
              }}
              variant="outline"
              disabled={
                acceptedFields.size === enhancementData.suggestions.length
              }
            >
              Accept All
            </Button>
            <Button
              onClick={handleApplyChanges}
              disabled={!hasAcceptedChanges}
              className="bg-blue-600 hover:bg-blue-700 text-white"
            >
              Apply Changes ({acceptedFields.size})
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default InlineEnhancementView;
