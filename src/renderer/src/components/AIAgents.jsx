import React, { useState, useEffect } from 'react';
import './AIAgents.css';

const AIAgents = () => {
  const [activeTab, setActiveTab] = useState('import');
  const [isLoading, setIsLoading] = useState(true);
  const [agentStatus, setAgentStatus] = useState(null);
  const [importFile, setImportFile] = useState(null);
  const [importResults, setImportResults] = useState(null);
  const [enrichContact, setEnrichContact] = useState('');
  const [enrichResults, setEnrichResults] = useState(null);
  const [domain, setDomain] = useState('');
  const [orgResults, setOrgResults] = useState(null);
  const [progress, setProgress] = useState({ percent: 0, message: '' });
  
  // Load agent availability status
  useEffect(() => {
    const checkAgentAvailability = async () => {
      setIsLoading(true);
      try {
        const response = await window.api.invoke('get-agent-availability');
        if (response.success) {
          setAgentStatus(response.data);
        } else {
          console.error('Error checking agent availability:', response.message);
        }
      } catch (error) {
        console.error('Error checking agent availability:', error);
      } finally {
        setIsLoading(false);
      }
    };
    
    checkAgentAvailability();
  }, []);
  
  // Handle file selection for import
  const handleFileSelect = (event) => {
    const file = event.target.files[0];
    if (file) {
      setImportFile(file);
      setImportResults(null);
    }
  };
  
  // Handle import submission
  const handleImport = async () => {
    if (!importFile) return;
    
    setIsLoading(true);
    setProgress({ percent: 0, message: 'Starting import...' });
    
    try {
      // Register for progress updates
      window.api.on('import-progress', (percent, message) => {
        setProgress({ percent, message });
      });
      
      const response = await window.api.invoke('import-contacts-from-file', importFile.path);
      
      if (response.success) {
        setImportResults(response.data);
      } else {
        setImportResults({ 
          success: false, 
          message: response.message,
          imported: 0,
          failed: 0
        });
      }
    } catch (error) {
      setImportResults({ 
        success: false, 
        message: error.message,
        imported: 0,
        failed: 0
      });
    } finally {
      setIsLoading(false);
      window.api.removeAllListeners('import-progress');
    }
  };
  
  // Handle enrich contact
  const handleEnrich = async () => {
    if (!enrichContact) return;
    
    setIsLoading(true);
    setProgress({ percent: 0, message: 'Starting enrichment...' });
    
    try {
      // Register for progress updates
      window.api.on('enrich-progress', (percent, message) => {
        setProgress({ percent, message });
      });
      
      const response = await window.api.invoke('enrich-contact', enrichContact, false);
      
      if (response.success) {
        setEnrichResults(response.data);
      } else {
        setEnrichResults({ 
          success: false, 
          message: response.message,
          changes: 0
        });
      }
    } catch (error) {
      setEnrichResults({ 
        success: false, 
        message: error.message,
        changes: 0
      });
    } finally {
      setIsLoading(false);
      window.api.removeAllListeners('enrich-progress');
    }
  };
  
  // Handle organization creation
  const handleCreateOrg = async () => {
    if (!domain) return;
    
    setIsLoading(true);
    setProgress({ percent: 0, message: 'Creating organization...' });
    
    try {
      // Register for progress updates
      window.api.on('org-progress', (percent, message) => {
        setProgress({ percent, message });
      });
      
      const response = await window.api.invoke('create-organization-from-domain', domain, []);
      
      if (response.success) {
        setOrgResults(response.data);
      } else {
        setOrgResults({ 
          success: false, 
          message: response.message
        });
      }
    } catch (error) {
      setOrgResults({ 
        success: false, 
        message: error.message
      });
    } finally {
      setIsLoading(false);
      window.api.removeAllListeners('org-progress');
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
            <span className={`status-value ${agentStatus.agentsInitialized ? 'active' : 'inactive'}`}>
              {agentStatus.agentsInitialized ? 'Yes' : 'No'}
            </span>
          </div>
          <div className="status-item">
            <span className="status-label">Local AI Available:</span>
            <span className={`status-value ${agentStatus.transformersAvailable ? 'active' : 'inactive'}`}>
              {agentStatus.transformersAvailable ? 'Yes' : 'No'}
            </span>
          </div>
        </div>
        
        <h4>Available Capabilities:</h4>
        <ul className="capabilities-list">
          <li className={agentStatus.capabilities?.contactImport ? 'available' : 'unavailable'}>
            Contact Import {agentStatus.capabilities?.contactImport ? '✓' : '✗'}
          </li>
          <li className={agentStatus.capabilities?.linkedInEnrichment ? 'available' : 'unavailable'}>
            LinkedIn Enrichment {agentStatus.capabilities?.linkedInEnrichment ? '✓' : '✗'}
          </li>
          <li className={agentStatus.capabilities?.organization ? 'available' : 'unavailable'}>
            Organization Creation {agentStatus.capabilities?.organization ? '✓' : '✗'}
          </li>
        </ul>
        
        {!agentStatus.transformersAvailable && (
          <div className="agent-warning">
            <p>⚠️ Local AI is not available. Some features will use fallback methods with reduced functionality.</p>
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
        <div className="progress-bar" style={{ width: `${progress.percent}%` }}></div>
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
          className={`tab-button ${activeTab === 'organization' ? 'active' : ''}`}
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
                
                <div className="file-input-container">
                  <input
                    type="file"
                    accept=".csv,.vcf"
                    onChange={handleFileSelect}
                    id="file-input"
                  />
                  <label htmlFor="file-input" className="file-input-label">
                    Choose File
                  </label>
                  <span className="file-name">
                    {importFile ? importFile.name : 'No file selected'}
                  </span>
                </div>
                
                <button 
                  className="action-button" 
                  onClick={handleImport}
                  disabled={!importFile || !agentStatus?.capabilities?.contactImport}
                >
                  Import Contacts
                </button>
                
                {importResults && (
                  <div className={`results-container ${importResults.success ? 'success' : 'error'}`}>
                    <h4>Import Results</h4>
                    {importResults.success ? (
                      <>
                        <p>{importResults.message}</p>
                        <div className="stats">
                          <div className="stat-item">
                            <span className="stat-label">Total:</span>
                            <span className="stat-value">{importResults.total}</span>
                          </div>
                          <div className="stat-item">
                            <span className="stat-label">Imported:</span>
                            <span className="stat-value">{importResults.imported}</span>
                          </div>
                          <div className="stat-item">
                            <span className="stat-label">Failed:</span>
                            <span className="stat-value">{importResults.failed}</span>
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
                <p>Enhance contact details with LinkedIn data.</p>
                
                <div className="input-group">
                  <label htmlFor="contact-id">Contact ID:</label>
                  <input
                    type="text"
                    id="contact-id"
                    value={enrichContact}
                    onChange={(e) => setEnrichContact(e.target.value)}
                    placeholder="Enter contact ID"
                  />
                </div>
                
                <button 
                  className="action-button" 
                  onClick={handleEnrich}
                  disabled={!enrichContact || !agentStatus?.capabilities?.linkedInEnrichment}
                >
                  Enrich Contact
                </button>
                
                {enrichResults && (
                  <div className={`results-container ${enrichResults.success ? 'success' : 'error'}`}>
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
                <p>Generate organization information from domain name.</p>
                
                <div className="input-group">
                  <label htmlFor="domain">Domain:</label>
                  <input
                    type="text"
                    id="domain"
                    value={domain}
                    onChange={(e) => setDomain(e.target.value)}
                    placeholder="example.com"
                  />
                </div>
                
                <button 
                  className="action-button" 
                  onClick={handleCreateOrg}
                  disabled={!domain || !agentStatus?.capabilities?.organization}
                >
                  Create Organization
                </button>
                
                {orgResults && (
                  <div className={`results-container ${orgResults.success ? 'success' : 'error'}`}>
                    <h4>Organization Results</h4>
                    {orgResults.success ? (
                      <>
                        <p>{orgResults.message}</p>
                        {orgResults.organization && (
                          <div className="org-details">
                            <p><strong>Name:</strong> {orgResults.organization.name}</p>
                            <p><strong>Domain:</strong> {orgResults.organization.domain}</p>
                            {orgResults.organization.description && (
                              <p><strong>Description:</strong> {orgResults.organization.description}</p>
                            )}
                            {orgResults.organization.industry && (
                              <p><strong>Industry:</strong> {orgResults.organization.industry}</p>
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