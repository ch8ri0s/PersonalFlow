import React, { FC } from 'react';
import PropTypes from 'prop-types';
import { FaUsers, FaBuilding, FaCalendarCheck } from 'react-icons/fa';
import '../styles/MetricsPanel.css';

interface MetricsPanelProps {
  metrics: any;
}

const MetricsPanel: React.FC<MetricsPanelProps> = ({ metrics }) => {
  return (
    <div className="metrics-panel">
      <div className="metric-card">
        <div className="metric-icon">
          <i className="fas fa-users"></i>
        </div>
        <div className="metric-content">
          <h3>Total Contacts</h3>
          <p className="metric-value">{metrics.totalContacts}</p>
        </div>
      </div>

      <div className="metric-card">
        <div className="metric-icon">
          <i className="fas fa-building"></i>
        </div>
        <div className="metric-content">
          <h3>Organizations</h3>
          <p className="metric-value">{metrics.totalOrganizations}</p>
        </div>
      </div>

      <div className="metric-card">
        <div className="metric-icon">
          <i className="fas fa-bell"></i>
        </div>
        <div className="metric-content">
          <h3>Pending Reminders</h3>
          <p className="metric-value">{metrics.pendingReminders}</p>
        </div>
      </div>
    </div>
  );
};

MetricsPanel.propTypes = {
  metrics: PropTypes.shape({
    totalContacts: PropTypes.number.isRequired,
    totalOrganizations: PropTypes.number.isRequired,
    pendingReminders: PropTypes.number.isRequired,
  }).isRequired,
};

export default MetricsPanel;
