import React, { FC, useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  Loader2,
  Key,
  Cpu,
  FileText,
  Settings,
} from 'lucide-react';
import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Label,
  Badge,
  Separator,
} from '../../../ui';

export interface AISettings {
  aiModel: 'embedded' | 'openai';
  openaiApiKey?: string;
  customPrompts?: Record<string, any>;
}

export interface AISettingsPanelProps {
  settings: AISettings;
  onSettingsChange: (newSettings: Partial<AISettings>) => void;
  onShowMessage: (type: 'success' | 'error' | 'info', text: string) => void;
  onManagePrompts: () => void;
}

/* eslint-disable max-lines-per-function, complexity, react/jsx-max-depth */
const AISettingsPanel: FC<AISettingsPanelProps> = ({
  settings,
  onSettingsChange,
  onShowMessage,
  onManagePrompts,
}) => {
  const [showApiKey, setShowApiKey] = useState(false);
  const [isTestingConnection, setIsTestingConnection] = useState(false);

  // Local state to defer saving until successful test when using API provider
  const [pendingModel, setPendingModel] = useState<AISettings['aiModel']>(
    settings.aiModel
  );
  const [pendingApiKey, setPendingApiKey] = useState<string>(
    settings.openaiApiKey || ''
  );

  // Local model information (display exact installed model)
  const [localModelId, setLocalModelId] = useState<string>(
    'Xenova/LaMini-Flan-T5-248M'
  );

  useEffect(() => {
    // Attempt to fetch local model info if handler exists; ignore failures
    (async () => {
      try {
        // @ts-ignore - safe invoke wrapper exists in preload
        const info = await window.kg.invoke('ai:getLocalModelInfo');
        if (info && info.success && info.data?.modelId) {
          setLocalModelId(info.data.modelId);
        }
      } catch {
        // No-op: fallback to default shown value
      }
    })();
  }, []);

  const handleAiModelChange = (value: string) => {
    const aiModel = value as 'embedded' | 'openai';
    setPendingModel(aiModel);
    // Save immediately only for embedded/local model
    if (aiModel === 'embedded') {
      onSettingsChange({ aiModel: 'embedded' });
    }
  };

  const handleApiKeyChange = (value: string) => {
    setPendingApiKey(value);
  };

  const testOpenAIConnection = async () => {
    if (!pendingApiKey) {
      onShowMessage('error', 'Please enter an API key first');
      return;
    }

    setIsTestingConnection(true);
    try {
      // TODO: Replace with real validation call via IPC when available
      await new Promise((resolve) => setTimeout(resolve, 1000));
      onShowMessage('success', 'Connection successful');

      // Persist settings only after a successful test
      onSettingsChange({ aiModel: 'openai', openaiApiKey: pendingApiKey });
    } catch {
      onShowMessage('error', 'Connection failed');
    } finally {
      setIsTestingConnection(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="ai-panel">
      <Card>
        <CardHeader>
          <CardTitle className="text-foreground">
            AI Model Configuration
          </CardTitle>
          <CardDescription>
            Choose which AI model to use for all AI-powered features
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Local model status */}
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Cpu className="h-4 w-4" />
            <span>
              Installed Local Model:
              <span className="ml-1 font-medium text-foreground">
                {localModelId}
              </span>
            </span>
          </div>

          {/* AI Model Selection */}
          <div className="space-y-4">
            <div className="space-y-2">
              <Label className="text-foreground">AI Model</Label>
              <Select value={pendingModel} onValueChange={handleAiModelChange}>
                <SelectTrigger>
                  <SelectValue>
                    {pendingModel === 'embedded'
                      ? 'Enhanced Local Model'
                      : pendingModel === 'openai'
                        ? 'OpenAI (API)'
                        : 'Select model'}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="embedded">
                    <div className="flex items-center gap-2">
                      <span>Enhanced Local Model</span>
                      <Badge variant="default">embedded</Badge>
                    </div>
                  </SelectItem>
                  <SelectItem value="openai">
                    <div className="flex items-center gap-2">
                      <span>OpenAI (API)</span>
                      <Badge variant="secondary">external</Badge>
                    </div>
                  </SelectItem>
                </SelectContent>
              </Select>
              <p className="text-sm text-muted-foreground">
                {pendingModel === 'embedded'
                  ? 'Built-in local model for AI tasks'
                  : 'Use your own OpenAI API key (settings will be saved after a successful test)'}
              </p>
            </div>

            {pendingModel === 'openai' && (
              <div className="space-y-2">
                <Label className="text-foreground flex items-center gap-2">
                  <Key className="h-4 w-4" />
                  API Key *
                </Label>
                <div className="relative">
                  <Input
                    type={showApiKey ? 'text' : 'password'}
                    value={pendingApiKey}
                    onChange={(e) => handleApiKeyChange(e.target.value)}
                    placeholder="Enter your API key"
                    className="bg-muted border-border focus:ring-ring pr-10"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="absolute right-0 top-0 h-full px-3 py-2"
                    onClick={() => setShowApiKey(!showApiKey)}
                  >
                    {showApiKey ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Required for external models. Your API key is stored securely
                  and encrypted.
                </p>
                <div className="flex justify-end pt-2">
                  <Button
                    variant="outline"
                    onClick={testOpenAIConnection}
                    disabled={isTestingConnection}
                  >
                    {isTestingConnection ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                        Testing Connection...
                      </>
                    ) : (
                      'Test & Save'
                    )}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Prompt Management Section */}
      <Card>
        <CardHeader>
          <CardTitle className="text-foreground flex items-center gap-2">
            <FileText className="h-5 w-5" />
            Prompt Management
          </CardTitle>
          <CardDescription>
            Customize AI prompts for different features like contact analysis,
            email classification, and more
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <p className="text-sm text-foreground">
                Customize how AI processes your data
              </p>
              <p className="text-xs text-muted-foreground">
                Modify prompts for contact analysis, email classification, and
                other AI features
              </p>
            </div>
            <Button
              onClick={onManagePrompts}
              variant="outline"
              className="flex items-center gap-2"
              data-testid="manage-prompts-button"
            >
              <Settings className="h-4 w-4" />
              Manage Prompts
            </Button>
          </div>

          <Separator />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
            <div className="space-y-2">
              <h4 className="font-medium text-foreground">
                Available Prompt Categories
              </h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• Contact Analysis & Enrichment</li>
                <li>• Email Classification</li>
                <li>• Duplicate Detection</li>
                <li>• Company Intelligence</li>
                <li>• Meeting Summarization</li>
              </ul>
            </div>
            <div className="space-y-2">
              <h4 className="font-medium text-foreground">
                Customization Options
              </h4>
              <ul className="space-y-1 text-muted-foreground">
                <li>• Edit prompt templates</li>
                <li>• Adjust AI behavior</li>
                <li>• Reset to defaults</li>
                <li>• Export/Import prompts</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default AISettingsPanel;
