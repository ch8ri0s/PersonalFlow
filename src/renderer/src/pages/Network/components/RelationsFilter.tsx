// SPDX-License-Identifier: EUPL-1.2
import React from 'react';
import { Filter } from 'lucide-react';
import {
  Button,
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from '../../../ui';

interface RelationsFilterProps {
  selectedRelations: string[];
  relationTypeOptions: { value: string; label: string }[];
  onToggleRelation: (relation: string) => void;
  tNetwork: (key: string) => string;
}

export const RelationsFilter: React.FC<RelationsFilterProps> = ({
  selectedRelations,
  relationTypeOptions,
  onToggleRelation,
  tNetwork,
}) => {
  return (
    <div
      className="flex items-center gap-2 text-muted-foreground"
      data-testid="page-network-relations-filter"
    >
      <Filter className="h-4 w-4" />
      <span className="text-sm">{tNetwork('relations')}</span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            className="h-8 px-2"
            data-testid="page-network-relations-button"
          >
            {selectedRelations.length} selected
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          {relationTypeOptions.map((opt) => {
            const active = selectedRelations.includes(opt.value);
            return (
              <DropdownMenuItem
                key={opt.value}
                onClick={() => onToggleRelation(opt.value)}
                className="flex items-center gap-2"
                data-testid={`page-network-relation-item-${opt.value}`}
              >
                <span className="flex-1 text-foreground">{opt.label}</span>
                {active && (
                  <span className="text-[10px] text-action-primary">
                    Selected
                  </span>
                )}
              </DropdownMenuItem>
            );
          })}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
};
