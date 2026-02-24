// SPDX-License-Identifier: EUPL-1.2
import React, { useRef, useEffect } from 'react';
import { GripVertical } from 'lucide-react';

interface ResizeHandleProps {
  onResize: (width: number) => void;
  minWidth?: number;
  maxWidth?: number;
  initialWidth: number;
}

const ResizeHandle: React.FC<ResizeHandleProps> = ({
  onResize,
  minWidth = 320,
  maxWidth = 600,
  initialWidth,
}) => {
  const isResizing = useRef(false);
  const startX = useRef(0);
  const startWidth = useRef(initialWidth);

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizing.current = true;
    startX.current = e.clientX;
    startWidth.current = initialWidth;

    // Add cursor style to body during resize
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  };

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isResizing.current) return;

      // Calculate new width (subtract because we're resizing from the right)
      const deltaX = startX.current - e.clientX;
      const newWidth = Math.max(
        minWidth,
        Math.min(maxWidth, startWidth.current + deltaX)
      );

      onResize(newWidth);
    };

    const handleMouseUp = () => {
      if (isResizing.current) {
        isResizing.current = false;

        // Remove cursor styles
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
      }
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);

    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [initialWidth, minWidth, maxWidth, onResize]);

  return (
    <div
      className="absolute left-0 top-0 bottom-0 w-1 bg-muted hover:bg-blue-400 dark:hover:bg-blue-500 cursor-col-resize transition-colors duration-200 group flex items-center justify-center"
      onMouseDown={handleMouseDown}
      style={{ transform: 'translateX(-50%)' }}
    >
      {/* Wider invisible hit area for easier grabbing */}
      <div
        className="absolute left-0 top-0 bottom-0 w-3"
        style={{ transform: 'translateX(-50%)' }}
      />

      {/* Visible grip indicator */}
      <div className="absolute opacity-0 group-hover:opacity-100 transition-opacity duration-200 bg-blue-400 dark:bg-blue-500 rounded-sm p-0.5">
        <GripVertical className="w-3 h-3 text-primary-foreground" />
      </div>
    </div>
  );
};

export default ResizeHandle;
