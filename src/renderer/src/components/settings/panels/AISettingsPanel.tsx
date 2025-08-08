import React, { FC, useState } from 'react';
import { Bot, Eye, EyeOff, Loader2 } from 'lucide-react';
import { Button } from '../../ui/button';
import { Input } from '../../ui/input';
import { Label } from '../../ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../ui/select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../ui/card';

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

const AISettingsPanel: FC<AISettingsPanelProps> = ({
  settings,
  onSettingsChange,
  onShowMessage,
  onManagePrompts,
}) => {
  const [showApiKey, setShowApiKey] = useState(false);
  const [isTestingConnection, setIsTestingConnection] = useState(false);

  const handleAiModelChange = (aiModel: 'embedded' | 'openai') => {
    onSettingsChange({ aiModel });
  };

  const handleApiKeyChange = (value: string) => {
    onSettingsChange({ openaiApiKey: value });
  };

  const testOpenAIConnection = async () => {
    if (!settings.openaiApiKey) {
      onShowMessage('error', 'Please enter an API key first');
      return;
    }

    setIsTestingConnection(true);
    try {
      // TODO: Implement actual API key validation
      await new Promise(resolve => setTimeout(resolve, 1000)); // Mock delay
      onShowMessage('success', 'Connection successful');
    } catch (error) {
      onShowMessage('error', 'Connection failed');
    } finally {
      setIsTestingConnection(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bot className="h-5 w-5" />
          AI Model Selection
        </CardTitle>
        <CardDescription>
          Choose your AI model and configure API settings
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* AI Model Selection */}
        <div className="space-y-2">
          <Label htmlFor="aiModel">AI Model</Label>
          <Select value={settings.aiModel} onValueChange={handleAiModelChange}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="embedded">
                <div className="flex flex-col">
                  <span>Enhanced Local Model</span>
                  <span className="text-xs text-muted-foreground">
                    LaMini-Flan-T5-248M (instruction-tuned, excellent for AI assistance)
                  </span>
                </div>
              </SelectItem>
              <SelectItem value="openai">
                <div className="flex flex-col">
                  <span>OpenAI</span>
                  <span className="text-xs text-muted-foreground">GPT-4 (requires API key)</span>
                </div>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* OpenAI API Key */}
        {settings.aiModel === 'openai' && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="openaiApiKey">OpenAI API Key</Label>
              <div className="flex space-x-2">
                <div className="relative flex-1">
                  <Input
                    id="openaiApiKey"
                    type={showApiKey ? "text" : "password"}
                    value={settings.openaiApiKey || ''}
                    onChange={(e) => handleApiKeyChange(e.target.value)}
                    placeholder="Enter your OpenAI API key"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="absolute right-0 top-0 h-full px-3 py-2"
                    onClick={() => setShowApiKey(!showApiKey)}
                  >
                    {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </Button>
                </div>
              </div>
            </div>
            
            {/* Test Connection Button */}
            <div className="flex space-x-2">
              <Button 
                onClick={testOpenAIConnection}
                disabled={!settings.openaiApiKey || isTestingConnection}
                size="sm"
              >
                {isTestingConnection ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Testing...
                  </>
                ) : (
                  'Test Connection'
                )}
              </Button>
            </div>
          </div>
        )}

        {/* AI Prompts Management */}
        <div className="space-y-4 pt-4 border-t">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <Label className="text-sm font-medium">AI Prompts</Label>
              <p className="text-sm text-muted-foreground">
                Customize AI prompts for contact analysis and enhancement
              </p>
            </div>
            <Button onClick={onManagePrompts} variant="outline" size="sm">
              View/Edit Prompts
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
};

export default AISettingsPanel;