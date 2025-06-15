import React from 'react';
import { User, Building2, Activity, Clock, CheckCircle, AlertCircle } from 'lucide-react';

interface AIContextBarProps {
  currentPage: string;
  selectedData?: any;
  activeMode: string;
}

const AIContextBar: React.FC<AIContextBarProps> = ({
  currentPage,
  selectedData,
  activeMode
}) => {
  const getContextInfo = () => {
    switch (currentPage) {
      case 'dashboard':
      case 'home':
        return {
          title: 'Data Overview',
          subtitle: 'Ready to analyze your CRM data',
          icon: Activity,
          status: 'ready',
          statusText: 'AI Ready'
        };
      case 'contacts':
        if (selectedData) {
          return {
            title: selectedData.name || 'Unknown Contact',
            subtitle: selectedData.company || 'No company',
            icon: User,
            status: 'selected',
            statusText: 'Contact Selected'
          };
        }
        return {
          title: 'Contacts View',
          subtitle: 'Select a contact to analyze',
          icon: User,
          status: 'waiting',
          statusText: 'No Selection'
        };
      case 'companies':
        if (selectedData) {
          return {
            title: selectedData.name || 'Unknown Company',
            subtitle: `${selectedData.contactCount || 0} contacts`,
            icon: Building2,
            status: 'selected',
            statusText: 'Company Selected'
          };
        }
        return {
          title: 'Companies View',
          subtitle: 'Select a company to analyze',
          icon: Building2,
          status: 'waiting',
          statusText: 'No Selection'
        };
      default:
        return {
          title: 'AI Assistant',
          subtitle: 'Ready to help',
          icon: Activity,
          status: 'ready',
          statusText: 'Ready'
        };
    }
  };

  const context = getContextInfo();
  const Icon = context.icon;

  const getStatusColor = () => {
    switch (context.status) {
      case 'ready':
      case 'selected':
        return 'text-green-600 dark:text-green-400';
      case 'processing':
        return 'text-blue-600 dark:text-blue-400';
      case 'waiting':
        return 'text-gray-500 dark:text-gray-400';
      case 'error':
        return 'text-red-600 dark:text-red-400';
      default:
        return 'text-gray-500 dark:text-gray-400';
    }
  };

  const getStatusIcon = () => {
    switch (context.status) {
      case 'ready':
      case 'selected':
        return <CheckCircle className="w-4 h-4" />;
      case 'processing':
        return <Clock className="w-4 h-4 animate-spin" />;
      case 'waiting':
        return <Clock className="w-4 h-4" />;
      case 'error':
        return <AlertCircle className="w-4 h-4" />;
      default:
        return <CheckCircle className="w-4 h-4" />;
    }
  };

  return (
    <div className="flex-shrink-0 bg-gray-50 dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 px-4 py-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <div className="flex-shrink-0">
            <Icon className="w-5 h-5 text-gray-600 dark:text-gray-400" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-gray-900 dark:text-gray-100 truncate">
              {context.title}
            </p>
            <p className="text-xs text-gray-600 dark:text-gray-400 truncate">
              {context.subtitle}
            </p>
          </div>
        </div>
        
        <div className="flex items-center space-x-2">
          <div className={`flex items-center space-x-1 ${getStatusColor()}`}>
            {getStatusIcon()}
            <span className="text-xs font-medium">
              {context.statusText}
            </span>
          </div>
        </div>
      </div>

      {/* Active Mode Indicator */}
      <div className="mt-2 flex items-center space-x-2">
        <div className="w-2 h-2 bg-blue-500 rounded-full"></div>
        <span className="text-xs text-gray-600 dark:text-gray-400 capitalize">
          {activeMode} mode active
        </span>
      </div>
    </div>
  );
};

export default AIContextBar;