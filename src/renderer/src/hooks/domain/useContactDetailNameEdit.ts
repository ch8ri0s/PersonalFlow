// SPDX-License-Identifier: EUPL-1.2
import { useCallback } from 'react';

interface UseContactDetailNameEditOptions {
  lastName: string | undefined;
  updateField: (field: string, value: unknown) => Promise<void>;
}

export function useContactDetailNameEdit({
  lastName,
  updateField,
}: UseContactDetailNameEditOptions) {
  const handleNameSave = useCallback(
    async (value: string) => {
      const trimmedValue = value.trim();
      if (!trimmedValue) {
        throw new Error('Name cannot be empty');
      }

      const spaceIndex = trimmedValue.indexOf(' ');
      if (spaceIndex === -1) {
        await updateField('firstName', trimmedValue);
        if (lastName) {
          await updateField('lastName', '');
        }
        return;
      }

      const firstName = trimmedValue.substring(0, spaceIndex);
      const rest = trimmedValue.substring(spaceIndex + 1).trim();
      await updateField('firstName', firstName);
      await updateField('lastName', rest);
    },
    [updateField, lastName]
  );

  const handleJobTitleSave = useCallback(
    async (value: string) => updateField('jobTitle', value),
    [updateField]
  );

  return { handleNameSave, handleJobTitleSave };
}
