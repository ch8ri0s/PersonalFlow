import React, { useRef, useState, useEffect } from 'react';
import { cn } from '../../utils/cn';
import { X } from 'lucide-react';
import './SidePanel.css';

interface SidePanelProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  defaultWidth?: number;
  minWidth?: number;
  maxWidth?: number;
  className?: string;
  persistKey?: string; // Optional key for localStorage persistence
}

export const SidePanel: React.FC<SidePanelProps> = ({
  open,
  onClose,
  title,
  children,
  defaultWidth = 450,
  minWidth = 300,
  maxWidth = 800,
  className,
  persistKey
}) => {
  // Initialize width state from localStorage if persistKey is provided
  const [width, setWidth] = useState(() => {
    if (persistKey) {
      const savedWidth = localStorage.getItem(persistKey);
      if (savedWidth) {
        const parsedWidth = parseInt(savedWidth, 10);
        // Ensure the saved width is within min/max constraints
        if (parsedWidth >= minWidth && parsedWidth <= maxWidth) {
          return parsedWidth;
        }
      }
    }
    return defaultWidth;
  });
  
  const [isResizing, setIsResizing] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const resizerRef = useRef<HTMLDivElement>(null);

  // Save width to localStorage when it changes
  useEffect(() => {
    if (persistKey && width !== defaultWidth) {
      localStorage.setItem(persistKey, width.toString());
    }
  }, [width, defaultWidth, persistKey]);

  // Resize handling
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing) return;
      
      // Calculate from the right edge of the screen
      const newWidth = window.innerWidth - e.clientX;
      
      // Apply min/max constraints
      if (newWidth >= minWidth && newWidth <= maxWidth) {
        setWidth(newWidth);
      }
    };
    
    const handleMouseUp = () => {
      setIsResizing(false);
      document.body.style.cursor = 'default';
    };
    
    if (isResizing) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = 'ew-resize';
    }
    
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = 'default';
    };
  }, [isResizing, minWidth, maxWidth]);

  // Start resizing
  const startResizing = () => {
    setIsResizing(true);
  };

  if (!open) return null;

  return (
    <div 
      className={cn(
        "side-panel-container",
        open && "side-panel-open"
      )}
      style={{ width: `${width}px` }}
    >
      {/* Resizer handle */}
      <div 
        ref={resizerRef}
        className="side-panel-resizer"
        onMouseDown={startResizing}
        title="Drag to resize"
      />
      
      {/* Main panel content */}
      <div 
        ref={panelRef}
        className={cn(
          "side-panel",
          className
        )}
      >
        {/* Header */}
        <div className="side-panel-header">
          <h2 className="side-panel-title">{title}</h2>
          <button 
            className="side-panel-close"
            onClick={onClose}
            title="Close panel"
          >
            <X size={18} />
          </button>
        </div>
        
        {/* Content */}
        <div className="side-panel-content">
          {children}
        </div>
      </div>
    </div>
  );
};
