import React, { useState } from 'react';
import { cn } from '../../utils/cn';

interface SwitchProps {
  checked?: boolean;
  onCheckedChange?: (checked: boolean) => void;
  disabled?: boolean;
  className?: string;
}

const Switch: React.FC<SwitchProps> = ({
  checked = false,
  onCheckedChange,
  disabled = false,
  className,
}) => {
  const [isChecked, setIsChecked] = useState(checked);

  const toggleSwitch = () => {
    if (disabled) return;

    const newValue = !isChecked;
    setIsChecked(newValue);
    onCheckedChange?.(newValue);
  };

  // Use the controlled value if provided
  const switchChecked = onCheckedChange ? checked : isChecked;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={switchChecked}
      disabled={disabled}
      className={cn(
        'relative inline-flex h-5 w-10 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-blue-600 focus:ring-offset-2',
        switchChecked
          ? 'bg-blue-600 dark:bg-blue-500'
          : 'bg-gray-200 dark:bg-gray-700',
        disabled && 'opacity-50 cursor-not-allowed',
        className
      )}
      onClick={toggleSwitch}
    >
      <span className="sr-only">{switchChecked ? 'On' : 'Off'}</span>
      <span
        className={cn(
          'pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white ring-0 transition duration-200 ease-in-out',
          switchChecked ? 'translate-x-5' : 'translate-x-0'
        )}
      />
    </button>
  );
};

export { Switch };
