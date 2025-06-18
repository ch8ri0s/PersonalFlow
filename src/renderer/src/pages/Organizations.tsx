import React from 'react';
import CompanyTrackingInterface from '../components/CompanyTrackingInterface';
import { useAnalytics } from '../hooks/useAnalytics';

const Organizations: React.FC = () => {
  // This will automatically track the page view when the component mounts
  useAnalytics();
  
  return <CompanyTrackingInterface />;
};

export default Organizations;
