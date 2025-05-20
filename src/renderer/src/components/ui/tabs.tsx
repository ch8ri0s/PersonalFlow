import React from 'react';
import { cn } from '../../lib/utils';

interface TabsProps {
  children: React.ReactNode;
  className?: string;
}

interface TabProps {
  children: React.ReactNode;
  className?: string;
}

export const Tabs: React.FC<TabsProps> = ({ children, className }) => {
  return (
    <div className={cn('flex flex-col', className)}>
      {children}
    </div>
  );
};

export const Tab: React.FC<TabProps> = ({ children, className }) => {
  return (
    <div className={cn('p-4', className)}>
      {children}
    </div>
  );
}; 