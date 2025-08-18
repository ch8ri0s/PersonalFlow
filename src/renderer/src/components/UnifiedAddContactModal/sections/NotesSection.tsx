import React from 'react';

interface NotesSectionProps {
  notes: string;
  onNotesChange: (notes: string) => void;
}

export const NotesSection: React.FC<NotesSectionProps> = ({
  notes,
  onNotesChange,
}) => {
  return (
    <div>
      <label className="block text-sm font-medium text-foreground mb-1">
        Notes
      </label>
      <textarea
        rows={4}
        value={notes}
        onChange={(e) => onNotesChange(e.target.value)}
        className="w-full rounded-lg bg-background border border-border focus:border-ring focus:ring-ring/50 focus:ring-2 px-3 py-2 text-sm outline-none transition text-foreground placeholder:text-muted-foreground resize-none"
        placeholder="Important details..."
      />
    </div>
  );
};
