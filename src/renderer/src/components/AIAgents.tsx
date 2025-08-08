import React, { useState, useEffect } from 'react';
import '../styles/AIAgents.css';
import { logger } from '../utils/logger';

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
  const [orgResults, setOrgResults] = useState<OrganizationResult | null>(null);
  const [domain, setDomain] = useState('');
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
          logger.error('Error checking agent availability:', response.message);
        }
      } catch (error: unknown) {
        logger.error('Error checking agent availability:', { error });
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
      const file = files[0] as File & { path?: string };
      setImportFile({
        name: file.name,
        path: file.path || file.name,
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
          </>
        )}
      </div>
    </div>
  );
};

export default AIAgents;
