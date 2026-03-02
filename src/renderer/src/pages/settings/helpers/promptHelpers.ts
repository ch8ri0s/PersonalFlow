// SPDX-License-Identifier: EUPL-1.2
import { PromptCategory } from '../../../components/settings/modals/PromptManagementModal';

export function updatePromptInCategory(
  categories: PromptCategory[],
  categoryName: string,
  promptKey: string,
  template: string
): PromptCategory[] {
  return categories.map((cat) => {
    if (cat.name !== categoryName) {
      return cat;
    }

    // Safely access prompt using Object.prototype.hasOwnProperty
    if (!Object.prototype.hasOwnProperty.call(cat.prompts, promptKey)) {
      return cat;
    }

    const allPrompts = Object.entries(cat.prompts);
    const updatedPrompts = Object.fromEntries(
      allPrompts.map(([key, prompt]) => {
        if (key === promptKey) {
          return [key, { ...prompt, template }];
        }
        return [key, prompt];
      })
    );

    return {
      ...cat,
      prompts: updatedPrompts,
    };
  });
}
