import React, { FC, useState } from 'react';
import { Edit, RotateCcw } from 'lucide-react';
import { Button } from '../../ui/button';
import { Label } from '../../ui/label';
import { TiptapEditor } from '../../ui/TiptapEditor';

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
  onSavePrompt: (category: string, key: string, template: string) => Promise<void>;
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
  const [selectedPrompt, setSelectedPrompt] = useState<SelectedPrompt | null>(null);
  const [editedPromptText, setEditedPromptText] = useState('');

  if (!isOpen) return null;

  const handleEditPrompt = (category: string, key: string, template: PromptTemplate) => {
    setSelectedPrompt({ category, key, template });
    setEditedPromptText(template.template);
  };

  const handleSavePrompt = async () => {
    if (!selectedPrompt) return;
    
    try {
      await onSavePrompt(selectedPrompt.category, selectedPrompt.key, editedPromptText);
      onShowMessage('success', 'Prompt saved successfully');
      setSelectedPrompt(null);
      setEditedPromptText('');
    } catch (error) {
      onShowMessage('error', 'Failed to save prompt');
    }
  };

  const handleResetPrompts = async () => {
    if (window.confirm('Are you sure you want to reset all prompts to defaults? This action cannot be undone.')) {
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

  const handleClose = () => {
    setSelectedPrompt(null);
    setEditedPromptText('');
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white dark:bg-gray-800 rounded-lg p-6 max-w-4xl w-full max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-semibold">AI Prompt Management</h2>
          <Button 
            variant="ghost" 
            size="sm" 
            onClick={handleClose}
          >
            ✕
          </Button>
        </div>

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
              <div key={category.name} className="border rounded-lg p-4">
                <h3 className="font-medium mb-2">{category.name}</h3>
                <p className="text-sm text-muted-foreground mb-3">{category.description}</p>
                
                <div className="space-y-2">
                  {Object.entries(category.prompts).map(([key, template]) => (
                    <div key={key} className="flex items-center justify-between p-2 border rounded">
                      <div>
                        <p className="font-medium text-sm">{template.name}</p>
                        <p className="text-xs text-muted-foreground">{template.description}</p>
                      </div>
                      <Button 
                        onClick={() => handleEditPrompt(category.name, key, template)}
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
                <p className="text-sm text-muted-foreground">{selectedPrompt.template.description}</p>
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
                <TiptapEditor
                  value={editedPromptText}
                  onChange={setEditedPromptText}
                  placeholder="Enter your prompt template..."
                  mode="code"
                  language="markdown"
                  className="h-64 min-h-[16rem]"
                />
                <div className="absolute top-2 right-2 text-xs text-muted-foreground bg-white dark:bg-gray-800 px-2 py-1 rounded border">
                  Template Editor
                </div>
              </div>
            </div>
            
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">
                  Use {`{{variableName}}`} for variable substitution
                </p>
                <p className="text-xs text-muted-foreground">
                  Example: {`{{#each items}}`} ... {`{{/each}}`} for loops
                </p>
              </div>
              <div className="flex space-x-2">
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
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default PromptManagementModal;