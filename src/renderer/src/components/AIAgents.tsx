import React, { useState, useEffect } from 'react';
import '../styles/AIAgents.css';

interface AgentCapabilities {
  contactImport?: boolean;
  linkedInEnrichment?: boolean;
  organization?: boolean;
}

interface AgentStatus {
  agentsInitialized: boolean;
  transformersAvailable: boolean;
  capabilities?: AgentCapabilities;
}

interface Progress {
  percent: number;
  message: string;
}

interface ImportResults {
  success: boolean;
  message: string;
  total?: number;
  imported?: number;
  failed?: number;
}

interface EnrichResults {
  success: boolean;
  message: string;
  changes?: number;
}

interface OrganizationResult {
  success: boolean;
  message: string;
  organization?: {
    id?: string;
    name?: string;
    domain?: string;
    description?: string;
    industry?: string;
  };
}

interface GmailSyncData {
  connectionStatus: {
    connected: boolean;
    email?: string;
  };
  recentMessages: Array<{
    id: string;
    from: string;
    subject: string;
    date: string;
    snippet: string;
  }>;
  recentEvents: Array<{
    id: string;
    summary: string;
    start: string;
    end: string;
    attendees: string[];
  }>;
  lastSync: string;
}

interface ImportFile {
  name: string;
  path: string;
}

const AIAgents: React.FC = () => {
  const [activeTab, setActiveTab] = useState<string>('import');
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [agentStatus, setAgentStatus] = useState<AgentStatus | null>(null);
  const [importFile, setImportFile] = useState<ImportFile | null>(null);
  const [importResults, setImportResults] = useState<ImportResults | null>(
    null
  );
  const [enrichContact, setEnrichContact] = useState<string>('');
  const [enrichResults, setEnrichResults] = useState<EnrichResults | null>(
    null
  );
  const [domain, setDomain] = useState<string>('');
  const [orgResults, setOrgResults] = useState<OrganizationResult | null>(null);
  const [gmailSyncData, setGmailSyncData] = useState<GmailSyncData | null>(null);
  const [isGmailSyncing, setIsGmailSyncing] = useState<boolean>(false);
  const [progress, setProgress] = useState<Progress>({
    percent: 0,
    message: '',
  });

  // Load agent availability status
  useEffect(() => {
    const checkAgentAvailability = async () => {
      setIsLoading(true);
      try {
        const api = window.api as any;
        const response = await api.invoke('get-agent-availability');
        if (response.success) {
          setAgentStatus(response.data);
        } else {
          console.error('Error checking agent availability:', response.message);
        }
      } catch (error: unknown) {
        console.error('Error checking agent availability:', error);
      } finally {
        setIsLoading(false);
      }
    };

    checkAgentAvailability();
  }, []);

  // Handle file selection for import
  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (files && files.length > 0) {
      const file = files[0];
      setImportFile({
        name: file.name,
        path: file.path,
      });
      setImportResults(null);
    }
  };

  // Handle contact import
  const handleImport = async () => {
    if (!importFile) return;

    setIsLoading(true);
    setProgress({ percent: 0, message: 'Starting import...' });

    try {
      const api = window.api as any;
      
      // Register for progress updates
      api.on('import-progress', (percent: number, message: string) => {
        setProgress({ percent, message });
      });

      const response = await api.invoke('import-contacts', importFile.path);

      if (response.success) {
        setImportResults(response.data);
      } else {
        setImportResults({
          success: false,
          message: response.message,
        });
      }
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      setImportResults({
        success: false,
        message: errorMessage,
      });
    } finally {
      setIsLoading(false);
      const api = window.api as any;
      api.removeAllListeners('import-progress');
    }
  };

  // Handle contact enrichment
  const handleEnrich = async () => {
    if (!enrichContact) return;

    setIsLoading(true);
    setProgress({ percent: 0, message: 'Enriching contact...' });

    try {
      const api = window.api as any;
      
      // Register for progress updates
      api.on('enrich-progress', (percent: number, message: string) => {
        setProgress({ percent, message });
      });

      const response = await api.invoke('enrich-contact', enrichContact);

      if (response.success) {
        setEnrichResults(response.data);
      } else {
        setEnrichResults({
          success: false,
          message: response.message,
        });
      }
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      setEnrichResults({
        success: false,
        message: errorMessage,
      });
    } finally {
      setIsLoading(false);
      const api = window.api as any;
      api.removeAllListeners('enrich-progress');
    }
  };

  // Handle organization creation
  const handleCreateOrg = async () => {
    if (!domain) return;

    setIsLoading(true);
    setProgress({ percent: 0, message: 'Creating organization...' });

    try {
      const api = window.api as any;
      
      // Register for progress updates
      api.on('org-progress', (percent: number, message: string) => {
        setProgress({ percent, message });
      });

      const response = await api.invoke(
        'create-organization-from-domain',
        domain,
        []
      );

      if (response.success) {
        setOrgResults(response.data);
      } else {
        setOrgResults({
          success: false,
          message: response.message,
        });
      }
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : 'Unknown error';
      setOrgResults({
        success: false,
        message: errorMessage,
      });
    } finally {
      setIsLoading(false);
      const api = window.api as any;
      api.removeAllListeners('org-progress');
    }
  };

  // Handle Gmail sync and data loading
  const handleGmailSync = async () => {
    setIsGmailSyncing(true);
    setProgress({ percent: 0, message: 'Checking Gmail connection...' });

    try {
      const api = window.api as any;
      
      // Get Gmail sync data
      setProgress({ percent: 25, message: 'Fetching Gmail data...' });
      const response = await api.invoke('gmail:getSyncData', 10);

      if (response.success) {
        setGmailSyncData(response.data);
        setProgress({ percent: 100, message: 'Gmail sync completed successfully' });
      } else {
        throw new Error(response.message || 'Failed to sync Gmail data');
      }
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('Gmail sync error:', errorMessage);
      setGmailSyncData({
        connectionStatus: { connected: false },
        recentMessages: [],
        recentEvents: [],
        lastSync: new Date().toISOString()
      });
      setProgress({ percent: 0, message: `Gmail sync failed: ${errorMessage}` });
    } finally {
      setIsGmailSyncing(false);
      // Clear progress after 3 seconds
      setTimeout(() => {
        setProgress({ percent: 0, message: '' });
      }, 3000);
    }
  };

  // Render agent availability status
  const renderAgentStatus = () => {
    if (!agentStatus) return <p>No agent information available</p>;

    return (
      <div className="agent-status">
        <h3>AI Agent Status</h3>
        <div className="status-grid">
          <div className="status-item">
            <span className="status-label">Agents Initialized:</span>
            <span
              className={`status-value ${
                agentStatus.agentsInitialized ? 'active' : 'inactive'
              }`}
            >
              {agentStatus.agentsInitialized ? 'Yes' : 'No'}
            </span>
          </div>
          <div className="status-item">
            <span className="status-label">Local AI Available:</span>
            <span
              className={`status-value ${
                agentStatus.transformersAvailable ? 'active' : 'inactive'
              }`}
            >
              {agentStatus.transformersAvailable ? 'Yes' : 'No'}
            </span>
          </div>
        </div>

        <h4>Available Capabilities:</h4>
        <ul className="capabilities-list">
          <li
            className={
              agentStatus.capabilities?.contactImport
                ? 'available'
                : 'unavailable'
            }
          >
            Contact Import {agentStatus.capabilities?.contactImport ? '✓' : '✗'}
          </li>
          <li
            className={
              agentStatus.capabilities?.linkedInEnrichment
                ? 'available'
                : 'unavailable'
            }
          >
            LinkedIn Enrichment{' '}
            {agentStatus.capabilities?.linkedInEnrichment ? '✓' : '✗'}
          </li>
          <li
            className={
              agentStatus.capabilities?.organization
                ? 'available'
                : 'unavailable'
            }
          >
            Organization Creation{' '}
            {agentStatus.capabilities?.organization ? '✓' : '✗'}
          </li>
        </ul>

        {!agentStatus.transformersAvailable && (
          <div className="agent-warning">
            <p>
              ⚠️ Local AI is not available. Some features will use fallback
              methods with reduced functionality.
            </p>
          </div>
        )}
      </div>
    );
  };

  // Render progress bar
  const renderProgress = () => {
    if (progress.percent === 0 && !progress.message) return null;

    return (
      <div className="progress-container">
        <div
          className="progress-bar"
          style={{ width: `${progress.percent}%` }}
        ></div>
        <div className="progress-text">{progress.message}</div>
      </div>
    );
  };

  return (
    <div className="ai-agents-container">
      <h2>AI Agents</h2>

      {renderAgentStatus()}

      <div className="agent-tabs">
        <button
          className={`tab-button ${activeTab === 'import' ? 'active' : ''}`}
          onClick={() => setActiveTab('import')}
        >
          Import Contacts
        </button>
        <button
          className={`tab-button ${activeTab === 'enrich' ? 'active' : ''}`}
          onClick={() => setActiveTab('enrich')}
        >
          Enrich Contact
        </button>
        <button
          className={`tab-button ${
            activeTab === 'organization' ? 'active' : ''
          }`}
          onClick={() => setActiveTab('organization')}
        >
          Create Organization
        </button>
        <button
          className={`tab-button ${activeTab === 'gmail' ? 'active' : ''}`}
          onClick={() => setActiveTab('gmail')}
        >
          Gmail Sync
        </button>
      </div>

      <div className="tab-content">
        {isLoading ? (
          <div className="loading-spinner">
            <div className="spinner"></div>
            <p>Processing your request...</p>
            {renderProgress()}
          </div>
        ) : (
          <>
            {activeTab === 'import' && (
              <div className="import-tab">
                <h3>Import Contacts</h3>
                <p>Import contacts from CSV or VCF files.</p>

                <div className="import-form">
                  <div className="form-group">
                    <label htmlFor="importFile">Select a file to import:</label>
                    <input
                      type="file"
                      id="importFile"
                      accept=".csv,.vcf"
                      onChange={handleFileSelect}
                    />
                    <p className="file-info">
                      {importFile ? importFile.name : 'No file selected'}
                    </p>
                  </div>

                  <button
                    className="btn btn-primary"
                    onClick={handleImport}
                    disabled={
                      !importFile || !agentStatus?.capabilities?.contactImport
                    }
                  >
                    Import Contacts
                  </button>
                </div>

                {importResults && (
                  <div
                    className={`results-container ${
                      importResults.success ? 'success' : 'error'
                    }`}
                  >
                    <h4>Import Results</h4>
                    {importResults.success ? (
                      <>
                        <p>{importResults.message}</p>
                        <div className="import-stats">
                          <div className="stat">
                            <span className="stat-label">Total Contacts:</span>
                            <span className="stat-value">
                              {importResults.total}
                            </span>
                          </div>
                          <div className="stat">
                            <span className="stat-label">Imported:</span>
                            <span className="stat-value">
                              {importResults.imported}
                            </span>
                          </div>
                          <div className="stat">
                            <span className="stat-label">Failed:</span>
                            <span className="stat-value">
                              {importResults.failed}
                            </span>
                          </div>
                        </div>
                      </>
                    ) : (
                      <p className="error-message">{importResults.message}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'enrich' && (
              <div className="enrich-tab">
                <h3>Enrich Contact</h3>
                <p>Enrich a contact&apos;s information from LinkedIn.</p>

                <div className="enrich-form">
                  <div className="form-group">
                    <label htmlFor="enrichContact">
                      LinkedIn Profile URL or Email:
                    </label>
                    <input
                      type="text"
                      id="enrichContact"
                      value={enrichContact}
                      onChange={(e) => setEnrichContact(e.target.value)}
                      placeholder="https://linkedin.com/in/username or email@domain.com"
                    />
                  </div>

                  <button
                    className="btn btn-primary"
                    onClick={handleEnrich}
                    disabled={
                      !enrichContact ||
                      !agentStatus?.capabilities?.linkedInEnrichment
                    }
                  >
                    Enrich Contact
                  </button>
                </div>

                {enrichResults && (
                  <div
                    className={`results-container ${
                      enrichResults.success ? 'success' : 'error'
                    }`}
                  >
                    <h4>Enrichment Results</h4>
                    {enrichResults.success ? (
                      <>
                        <p>{enrichResults.message}</p>
                        <p>Fields updated: {enrichResults.changes}</p>
                      </>
                    ) : (
                      <p className="error-message">{enrichResults.message}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'organization' && (
              <div className="organization-tab">
                <h3>Create Organization</h3>
                <p>Auto-create an organization profile from a domain name.</p>

                <div className="org-form">
                  <div className="form-group">
                    <label htmlFor="domain">Domain Name:</label>
                    <input
                      type="text"
                      id="domain"
                      value={domain}
                      onChange={(e) => setDomain(e.target.value)}
                      placeholder="example.com"
                    />
                  </div>

                  <button
                    className="btn btn-primary"
                    onClick={handleCreateOrg}
                    disabled={
                      !domain || !agentStatus?.capabilities?.organization
                    }
                  >
                    Create Organization
                  </button>
                </div>

                {orgResults && (
                  <div
                    className={`results-container ${
                      orgResults.success ? 'success' : 'error'
                    }`}
                  >
                    <h4>Organization Results</h4>
                    {orgResults.success ? (
                      <>
                        <p>{orgResults.message}</p>
                        {orgResults.organization && (
                          <div className="org-details">
                            <p>
                              <strong>Name:</strong>{' '}
                              {orgResults.organization.name}
                            </p>
                            <p>
                              <strong>Domain:</strong>{' '}
                              {orgResults.organization.domain}
                            </p>
                            {orgResults.organization.description && (
                              <p>
                                <strong>Description:</strong>{' '}
                                {orgResults.organization.description}
                              </p>
                            )}
                            {orgResults.organization.industry && (
                              <p>
                                <strong>Industry:</strong>{' '}
                                {orgResults.organization.industry}
                              </p>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="error-message">{orgResults.message}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'gmail' && (
              <div className="gmail-tab">
                <h3>Gmail Integration & Sync</h3>
                <p>Test Gmail connectivity and sync recent messages and calendar events.</p>

                <div className="gmail-sync-form">
                  <div className="sync-controls">
                    <button
                      className="btn btn-primary"
                      onClick={handleGmailSync}
                      disabled={isGmailSyncing}
                    >
                      {isGmailSyncing ? 'Syncing...' : 'Sync Gmail Data'}
                    </button>
                    
                    {gmailSyncData?.lastSync && (
                      <p className="last-sync">
                        Last sync: {new Date(gmailSyncData.lastSync).toLocaleString()}
                      </p>
                    )}
                  </div>

                  {/* Connection Status */}
                  {gmailSyncData && (
                    <div className="connection-status">
                      <h4>Connection Status</h4>
                      <div className={`status-indicator ${gmailSyncData.connectionStatus.connected ? 'connected' : 'disconnected'}`}>
                        <span className="status-icon">
                          {gmailSyncData.connectionStatus.connected ? '✅' : '❌'}
                        </span>
                        <span className="status-text">
                          {gmailSyncData.connectionStatus.connected 
                            ? `Connected as ${gmailSyncData.connectionStatus.email || 'Unknown'}` 
                            : 'Not connected'}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Recent Messages */}
                  {gmailSyncData?.recentMessages && gmailSyncData.recentMessages.length > 0 && (
                    <div className="recent-messages">
                      <h4>Recent Messages ({gmailSyncData.recentMessages.length})</h4>
                      <div className="messages-list">
                        {gmailSyncData.recentMessages.slice(0, 10).map((message, index) => (
                          <div key={message.id} className="message-item">
                            <div className="message-header">
                              <span className="message-from">{message.from}</span>
                              <span className="message-date">
                                {new Date(message.date).toLocaleDateString()}
                              </span>
                            </div>
                            <div className="message-subject">{message.subject}</div>
                            <div className="message-snippet">{message.snippet}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Recent Calendar Events */}
                  {gmailSyncData?.recentEvents && gmailSyncData.recentEvents.length > 0 && (
                    <div className="recent-events">
                      <h4>Recent Calendar Events ({gmailSyncData.recentEvents.length})</h4>
                      <div className="events-list">
                        {gmailSyncData.recentEvents.slice(0, 10).map((event, index) => (
                          <div key={event.id} className="event-item">
                            <div className="event-header">
                              <span className="event-summary">{event.summary}</span>
                              <span className="event-date">
                                {new Date(event.start).toLocaleDateString()}
                              </span>
                            </div>
                            <div className="event-time">
                              {new Date(event.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} - 
                              {new Date(event.end).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </div>
                            {event.attendees && event.attendees.length > 0 && (
                              <div className="event-attendees">
                                Attendees: {event.attendees.slice(0, 3).join(', ')}
                                {event.attendees.length > 3 && ` +${event.attendees.length - 3} more`}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* No Data Message */}
                  {gmailSyncData && 
                   (!gmailSyncData.recentMessages || gmailSyncData.recentMessages.length === 0) &&
                   (!gmailSyncData.recentEvents || gmailSyncData.recentEvents.length === 0) && (
                    <div className="no-data-message">
                      <p>No recent Gmail messages or calendar events found.</p>
                      {!gmailSyncData.connectionStatus.connected && (
                        <p>Please check your Gmail connection in the Integrations settings.</p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};

export default AIAgents;
