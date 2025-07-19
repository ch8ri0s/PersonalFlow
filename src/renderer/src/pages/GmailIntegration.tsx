import React from 'react'
import GmailIntegration from '../components/GmailIntegration'

const GmailIntegrationPage: React.FC = () => {
  return (
    <div className="page-container">
      <div className="page-header">
        <h1>Gmail Integration</h1>
        <p>Connect your Gmail account to get AI-powered contact suggestions</p>
      </div>
      <div className="page-content">
        <GmailIntegration />
      </div>
    </div>
  )
}

export default GmailIntegrationPage