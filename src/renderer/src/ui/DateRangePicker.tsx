// SPDX-License-Identifier: EUPL-1.2
import React, { useState } from 'react';
import { Calendar, ChevronDown } from 'lucide-react';
import { Button } from './shadcn/button';
import { Card, CardContent } from './Card';
import { Popover, PopoverContent, PopoverTrigger } from './Popover';

interface DateRange {
  from: Date;
  to: Date;
}

interface DateRangePickerProps {
  value?: DateRange;
  onChange?: (range: DateRange) => void;
  placeholder?: string;
}

const DateRangePicker: React.FC<DateRangePickerProps> = ({
  value,
  onChange,
  placeholder = 'Select date range',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [tempRange, setTempRange] = useState<DateRange | null>(value || null);

  const formatDateRange = (range: DateRange | null) => {
    if (!range) return placeholder;
    return `${range.from.toLocaleDateString()} - ${range.to.toLocaleDateString()}`;
  };

  const handlePresetClick = (days: number) => {
    const to = new Date();
    const from = new Date();
    from.setDate(to.getDate() - days);

    const range = { from, to };
    setTempRange(range);
    if (onChange) {
      onChange(range);
    }
    setIsOpen(false);
  };

  const presets = [
    { label: 'Last 7 days', days: 7 },
    { label: 'Last 30 days', days: 30 },
    { label: 'Last 3 months', days: 90 },
    { label: 'Last 6 months', days: 180 },
    { label: 'Last year', days: 365 },
  ];

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger>
        <Button
          variant="outline"
          className="justify-start text-left font-normal"
        >
          <Calendar className="mr-2 h-4 w-4" aria-hidden="true" />
          {formatDateRange(tempRange)}
          <ChevronDown className="ml-auto h-4 w-4" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 p-0" align="start">
        <Card>
          <CardContent className="p-4">
            <div className="space-y-2">
              <h4 className="font-medium text-sm">Quick Select</h4>
              {presets.map((preset) => (
                <Button
                  key={preset.days}
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start"
                  onClick={() => handlePresetClick(preset.days)}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      </PopoverContent>
    </Popover>
  );
};

export { DateRangePicker, type DateRange };
