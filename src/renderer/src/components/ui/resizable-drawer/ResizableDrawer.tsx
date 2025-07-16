import React, { useEffect, useRef, useState } from 'react';

interface ResizableDrawerProps {
  open: boolean;
  onClose: () => void;
  initialWidth?: number;
  minWidth?: number;
  maxWidth?: number;
  position?: 'right' | 'left';
  children: React.ReactNode;
}

export const ResizableDrawer: React.FC<ResizableDrawerProps> = ({
  open,
  onClose,
  initialWidth = 350,
  minWidth = 250,
  maxWidth = 600,
  position = 'right',
  children
}) => {
  const [width, setWidth] = useState(initialWidth);
  const [isDragging, setIsDragging] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);
  const resizerRef = useRef<HTMLDivElement>(null);
  const startXRef = useRef<number>(0);
  const startWidthRef = useRef<number>(initialWidth);

  // Set CSS variable for drawer width
  useEffect(() => {
    if (drawerRef.current) {
      document.documentElement.style.setProperty('--drawer-width', `${width}px`);
    }
  }, [width, open]);

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    startXRef.current = e.clientX;
    startWidthRef.current = width;
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (!isDragging) return;
    
    const delta = position === 'right' 
      ? startXRef.current - e.clientX 
      : e.clientX - startXRef.current;
    
    let newWidth = startWidthRef.current + delta;
    newWidth = Math.max(minWidth, Math.min(maxWidth, newWidth));
    
    setWidth(newWidth);
  };

  const handleMouseUp = () => {
    setIsDragging(false);
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  };

  useEffect(() => {
    if (isDragging) {
      document.addEventListener('mousemove', handleMouseMove);
      document.addEventListener('mouseup', handleMouseUp);
    }
    
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging]);

  return (
    <div 
      ref={drawerRef}
      className={`drawer-container ${open ? 'open' : ''}`}
      style={{ [position]: 0 }}
    >
      <div 
        ref={resizerRef}
        className={`drawer-resizer ${isDragging ? 'dragging' : ''}`}
        onMouseDown={handleMouseDown}
        style={{ [position === 'right' ? 'left' : 'right']: 0 }}
      />
      <div className="drawer-content">
        {children}
      </div>
    </div>
  );
};

export default ResizableDrawer;