import React from 'react';
import { NavLink } from 'react-router-dom';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../ui/tooltip';
import { cn } from '../../utils/cn';

export interface NavItemProps {
  to: string;
  label: string;
  icon: React.ReactNode;
  collapsed?: boolean;
  onClick?: () => void;
  exact?: boolean;
}

export const NavItem: React.FC<NavItemProps> = ({
  to,
  label,
  icon,
  collapsed = false,
  onClick,
  exact = false,
}) => {
  const content = (
    <NavLink
      to={to}
      end={exact}
      onClick={onClick}
      className={({ isActive }) =>
        cn(
          'flex h-sidebar-item items-center rounded-md px-3 text-sm font-medium transition-colors',
          'hover:bg-accent/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          isActive
            ? 'bg-accent/10 text-accent'
            : 'text-muted-foreground hover:text-foreground'
        )
      }
    >
      <div className="mr-3 flex h-5 w-5 items-center justify-center">
        {icon}
      </div>
      {!collapsed && <span>{label}</span>}
    </NavLink>
  );

  if (collapsed) {
    return (
      <TooltipProvider delayDuration={300}>
        <Tooltip>
          <TooltipTrigger asChild>{content}</TooltipTrigger>
          <TooltipContent side="right" align="center">
            {label}
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>
    );
  }

  return content;
}; 