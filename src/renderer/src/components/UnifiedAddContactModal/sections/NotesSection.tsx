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
      <label className="block text-sm font-medium text-zinc-700 dark:text-zinc-300 mb-1">
        Notes
      </label>
      <textarea
        rows={4}
        value={notes}
        onChange={(e) => onNotesChange(e.target.value)}
        className="w-full rounded-lg bg-[color-mix(in_oklab,var(--color-gray-50)_60%,transparent)] dark:bg-[color-mix(in_oklab,var(--color-gray-900)_50%,transparent)] border border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] focus:border-[var(--color-brand-500)] dark:focus:border-[var(--color-brand-400)] px-3 py-2 text-sm outline-none transition text-[var(--color-gray-800)] dark:text-[var(--color-gray-200)] placeholder-[var(--color-gray-500)] resize-none"
        placeholder="Important details..."
      />
    </div>
  );
};
