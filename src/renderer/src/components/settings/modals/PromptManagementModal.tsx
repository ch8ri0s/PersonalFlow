import React, { FC, useState } from 'react';
import { Edit, RotateCcw } from 'lucide-react';
import {
  Button,
  Label,
  Textarea,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '../../../ui';

// Types from existing Settings component
export interface PromptTemplate {
  name: string;
  description: string;
  version: string;
  template: string;
}

export interface PromptCategory {
  name: string;
  description: string;
  prompts: Record<string, PromptTemplate>;
}

export interface SelectedPrompt {
  category: string;
  key: string;
  template: PromptTemplate;
}

export interface PromptManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  availablePrompts: PromptCategory[];
  onSavePrompt: (
    category: string,
    key: string,
    template: string
  ) => Promise<void>;
  onResetPrompts: () => Promise<void>;
  onShowMessage: (type: 'success' | 'error' | 'info', text: string) => void;
}

const PromptManagementModal: FC<PromptManagementModalProps> = ({
  isOpen,
  onClose,
  availablePrompts,
  onSavePrompt,
  onResetPrompts,
  onShowMessage,
}) => {
  const [selectedPrompt, setSelectedPrompt] = useState<SelectedPrompt | null>(
    null
  );
  const [editedPromptText, setEditedPromptText] = useState('');

  const handleClose = () => {
    setSelectedPrompt(null);
    setEditedPromptText('');
    onClose();
  };

  const handleEditPrompt = (
    category: string,
    key: string,
    template: PromptTemplate
  ) => {
    setSelectedPrompt({ category, key, template });
    setEditedPromptText(template.template);
  };

  const handleSavePrompt = async () => {
    if (!selectedPrompt) return;

    try {
      await onSavePrompt(
        selectedPrompt.category,
        selectedPrompt.key,
        editedPromptText
      );
      onShowMessage('success', 'Prompt saved successfully');
      setSelectedPrompt(null);
      setEditedPromptText('');
    } catch (error) {
      onShowMessage('error', 'Failed to save prompt');
    }
  };

  const handleResetPrompts = async () => {
    if (
      window.confirm(
        'Are you sure you want to reset all prompts to defaults? This action cannot be undone.'
      )
    ) {
      try {
        await onResetPrompts();
        onShowMessage('success', 'All prompts have been reset to defaults');
        setSelectedPrompt(null);
        setEditedPromptText('');
      } catch (error) {
        onShowMessage('error', 'Failed to reset prompts');
      }
    }
  };
  return (
    <Dialog
      open={isOpen}
      onOpenChange={(o) => {
        if (!o) handleClose();
      }}
    >
      <DialogContent className="max-w-4xl w-full max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>AI Prompt Management</DialogTitle>
          <DialogDescription>
            View and edit prompt templates per category
          </DialogDescription>
        </DialogHeader>

        {!selectedPrompt ? (
          // Prompt List View
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">
                Select a prompt to edit. Changes will be saved automatically.
              </p>
              <Button onClick={handleResetPrompts} variant="outline" size="sm">
                <RotateCcw className="h-4 w-4 mr-2" />
                Reset to Defaults
              </Button>
            </div>

            {availablePrompts.map((category) => (
              <div
                key={category.name}
                className="border border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] rounded-[var(--radius-md)] p-4 bg-[var(--surface-default)]"
              >
                <h3 className="font-medium mb-2">{category.name}</h3>
                <p className="text-sm text-muted-foreground mb-3">
                  {category.description}
                </p>

                <div className="space-y-2">
                  {Object.entries(category.prompts).map(([key, template]) => (
                    <div
                      key={key}
                      className="flex items-center justify-between p-2 border border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)] rounded-[var(--radius-sm)] hover:bg-[var(--color-brand-50)] dark:hover:bg-[var(--color-brand-900)]/20 transition-colors"
                    >
                      <div>
                        <p className="font-medium text-sm">{template.name}</p>
                        <p className="text-xs text-muted-foreground">
                          {template.description}
                        </p>
                      </div>
                      <Button
                        onClick={() =>
                          handleEditPrompt(category.name, key, template)
                        }
                        variant="outline"
                        size="sm"
                      >
                        <Edit className="h-4 w-4 mr-2" />
                        Edit
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          // Prompt Edit View
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-medium">{selectedPrompt.template.name}</h3>
                <p className="text-sm text-muted-foreground">
                  {selectedPrompt.template.description}
                </p>
              </div>
              <Button
                onClick={() => setSelectedPrompt(null)}
                variant="outline"
                size="sm"
              >
                ← Back to List
              </Button>
            </div>

            <div className="space-y-2">
              <Label htmlFor="promptText">Prompt Template</Label>
              <div className="relative">
                <Textarea
                  id="promptText"
                  value={editedPromptText}
                  onChange={(e) => setEditedPromptText(e.target.value)}
                  placeholder="Enter your prompt template..."
                  className="h-64 min-h-[16rem] font-mono text-sm"
                />
                <div className="absolute top-2 right-2 text-xs text-muted-foreground bg-[var(--surface-default)] px-2 py-1 rounded border border-[var(--color-gray-200)] dark:border-[var(--color-gray-700)]">
                  Template Editor
                </div>
              </div>
            </div>

            <DialogFooter className="justify-end">
              <Button
                onClick={() => {
                  setSelectedPrompt(null);
                  setEditedPromptText('');
                }}
                variant="outline"
                size="sm"
              >
                Cancel
              </Button>
              <Button onClick={handleSavePrompt} size="sm">
                Save Changes
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default PromptManagementModal;
