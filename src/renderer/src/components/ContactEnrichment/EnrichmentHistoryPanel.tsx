import React, { useState, useEffect } from 'react';
import { Clock, TrendingUp, Filter, AlertCircle, CheckCircle, Eye } from 'lucide-react';
import { logger } from '../../utils/logger';
import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from '../../ui';

interface EnrichmentLog {
  id: string;
  contact_id: string;
  enrichment_type: string;
  field_updated: string;
  previous_value: string | null;
  new_value: string | null;
  confidence_score: number;
  source: string | null;
  enrichment_agent: string | null;
  created_at: string;
}

interface EnrichmentHistoryPanelProps {
  contactId: string;
  className?: string;
}

export const EnrichmentHistoryPanel: React.FC<EnrichmentHistoryPanelProps> = ({ 
  contactId, 
  className = '' 
}) => {
  const [enrichmentHistory, setEnrichmentHistory] = useState<EnrichmentLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [minConfidence, setMinConfidence] = useState<number>(0);
  const [showDetails, setShowDetails] = useState<Set<string>>(new Set());

  useEffect(() => {
    loadEnrichmentHistory();
  }, [contactId, minConfidence]);

  const loadEnrichmentHistory = async () => {
    try {
      setLoading(true);
      setError(null);
      
      // Check if the API method exists
      if (!window.api || !window.api['enrichment:get-history']) {
        setError('Enrichment history service is not available');
        return;
      }
      
      const result = await window.api['enrichment:get-history'](
        contactId, 
        minConfidence > 0 ? minConfidence : undefined
      );
      
      if (result.success) {
        setEnrichmentHistory(result.data || []);
      } else {
        setError(result.message || 'Failed to load enrichment history');
      }
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : String(err);
      
      // Log detailed error information for debugging
      logger.error('Detailed error loading enrichment history:', {
        error: err,
        message: errorMessage,
        contactId,
        minConfidence,
        apiAvailable: !!window.api,
        handlerAvailable: !!(window.api && window.api['enrichment:get-history'])
      });
      
      // Provide more helpful error messages
      if (errorMessage.includes('No handler registered')) {
        setError('Enrichment history feature is not available. The service may need to be enabled.');
      } else {
        setError(`Failed to retrieve enrichment history: ${errorMessage}`);
      }
      
      logger.error('Error loading enrichment history:', { error: err });
    } finally {
      setLoading(false);
    }
  };

  const getConfidenceColor = (confidence: number) => {
    if (confidence >= 0.9) return 'text-green-600 bg-green-50';
    if (confidence >= 0.7) return 'text-yellow-600 bg-yellow-50';
    return 'text-red-600 bg-red-50';
  };

  const getConfidenceIcon = (confidence: number) => {
    if (confidence >= 0.9) return CheckCircle;
    if (confidence >= 0.7) return AlertCircle;
    return AlertCircle;
  };

  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'social':
        return '🔗';
      case 'company':
        return '🏢';
      case 'title':
        return '👔';
      case 'contact':
        return '📞';
      case 'location':
        return '📍';
      default:
        return '📝';
    }
  };

  const toggleDetails = (logId: string) => {
    const newShowDetails = new Set(showDetails);
    if (newShowDetails.has(logId)) {
      newShowDetails.delete(logId);
    } else {
      newShowDetails.add(logId);
    }
    setShowDetails(newShowDetails);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString();
  };

  if (loading) {
    return (
      <div className={`p-4 ${className}`}>
        <div className="animate-pulse">
          <div className="h-4 bg-gray-200 rounded w-1/4 mb-2"></div>
          <div className="space-y-2">
            {[1, 2, 3].map(i => (
              <div key={i} className="h-16 bg-gray-100 rounded"></div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`p-4 bg-white rounded-lg border ${className}`}>
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center space-x-2">
          <TrendingUp className="h-5 w-5 text-blue-600" />
          <h3 className="text-lg font-semibold text-gray-900">Enrichment History</h3>
        </div>
        
        <div className="flex items-center space-x-2">
          <Filter className="h-4 w-4 text-gray-500" />
          <Select
            value={String(minConfidence)}
            onValueChange={(val) => setMinConfidence(Number(val))}
          >
            <SelectTrigger className="h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="0">All confidence levels</SelectItem>
              <SelectItem value="0.5">50%+ confidence</SelectItem>
              <SelectItem value="0.7">70%+ confidence</SelectItem>
              <SelectItem value="0.9">90%+ confidence</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-md">
          <p className="text-sm text-red-600">{error}</p>
        </div>
      )}

      {enrichmentHistory.length === 0 ? (
        <div className="text-center py-8 text-gray-500">
          <TrendingUp className="h-12 w-12 mx-auto mb-2 text-gray-300" />
          <p>No enrichment history found</p>
          {minConfidence > 0 && (
            <p className="text-sm mt-1">Try lowering the confidence filter</p>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {enrichmentHistory.map((log) => {
            const ConfidenceIcon = getConfidenceIcon(log.confidence_score);
            const isExpanded = showDetails.has(log.id);
            
            return (
              <div
                key={log.id}
                className="border border-gray-200 rounded-lg p-3 hover:bg-gray-50 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-3">
                    <span className="text-lg">{getTypeIcon(log.enrichment_type)}</span>
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="font-medium text-gray-900 capitalize">
                          {log.enrichment_type}
                        </span>
                        <span className="text-sm text-gray-500">•</span>
                        <span className="text-sm text-gray-600">{log.field_updated}</span>
                      </div>
                      <div className="flex items-center space-x-2 mt-1">
                        <Clock className="h-3 w-3 text-gray-400" />
                        <span className="text-xs text-gray-500">
                          {formatDate(log.created_at)}
                        </span>
                        {log.source && (
                          <>
                            <span className="text-xs text-gray-400">•</span>
                            <span className="text-xs text-gray-500 capitalize">
                              {log.source}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  
                  <div className="flex items-center space-x-2">
                    <div className={`flex items-center space-x-1 px-2 py-1 rounded-full text-xs ${getConfidenceColor(log.confidence_score)}`}>
                      <ConfidenceIcon className="h-3 w-3" />
                      <span>{Math.round(log.confidence_score * 100)}%</span>
                    </div>
                    <button
                      onClick={() => toggleDetails(log.id)}
                      className="p-1 text-gray-400 hover:text-gray-600 transition-colors"
                      title={isExpanded ? 'Hide details' : 'Show details'}
                    >
                      <Eye className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-3 pt-3 border-t border-gray-100">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                      <div>
                        <span className="font-medium text-gray-600">Previous value:</span>
                        <div className="mt-1 p-2 bg-red-50 border border-red-200 rounded text-red-800">
                          {log.previous_value || 'None'}
                        </div>
                      </div>
                      <div>
                        <span className="font-medium text-gray-600">New value:</span>
                        <div className="mt-1 p-2 bg-green-50 border border-green-200 rounded text-green-800">
                          {log.new_value || 'None'}
                        </div>
                      </div>
                    </div>
                    {log.enrichment_agent && (
                      <div className="mt-2">
                        <span className="text-xs text-gray-500">
                          Enhanced by: {log.enrichment_agent}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};