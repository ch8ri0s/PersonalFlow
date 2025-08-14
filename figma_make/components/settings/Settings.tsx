import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Switch } from '../ui/switch';
import { Separator } from '../ui/separator';
import { Badge } from '../ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Progress } from '../ui/progress';
import { 
  Settings as SettingsIcon, 
  Bot, 
  Shield, 
  Link,
  Github,
  Mail,
  Slack,
  Chrome,
  Cloud,
  Wifi,
  RefreshCw,
  CheckCircle,
  AlertCircle,
  Key
} from 'lucide-react';

interface AIModel {
  id: string;
  name: string;
  type: 'embedded' | 'external';
  description: string;
  requiresApiKey: boolean;
}

export function Settings() {
  const [selectedModel, setSelectedModel] = useState('gpt-4-embedded');
  const [modelApiKey, setModelApiKey] = useState('');

  const aiModels: AIModel[] = [
    {
      id: 'gpt-4-embedded',
      name: 'GPT-4 (Embedded)',
      type: 'embedded',
      description: 'Built-in GPT-4 model for all AI tasks',
      requiresApiKey: false
    },
    {
      id: 'gpt-4-external',
      name: 'GPT-4 (External)',
      type: 'external',
      description: 'Use your own OpenAI API key',
      requiresApiKey: true
    },
    {
      id: 'claude-3-embedded',
      name: 'Claude-3 (Embedded)',
      type: 'embedded',
      description: 'Built-in Claude-3 model for all AI tasks',
      requiresApiKey: false
    },
    {
      id: 'claude-3-external',
      name: 'Claude-3 (External)',
      type: 'external',
      description: 'Use your own Anthropic API key',
      requiresApiKey: true
    },
    {
      id: 'gemini-embedded',
      name: 'Gemini (Embedded)',
      type: 'embedded',
      description: 'Built-in Gemini model for all AI tasks',
      requiresApiKey: false
    },
    {
      id: 'gemini-external',
      name: 'Gemini (External)',
      type: 'external',
      description: 'Use your own Google API key',
      requiresApiKey: true
    }
  ];

  const getSelectedModel = (modelId: string) => {
    return aiModels.find(model => model.id === modelId);
  };

  const isExternalModel = (modelId: string) => {
    const model = getSelectedModel(modelId);
    return model?.type === 'external';
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-foreground">Settings</h1>
        <p className="text-muted-foreground">Manage your CRM preferences and integrations</p>
      </div>

      <Tabs defaultValue="general" className="space-y-6">
        <TabsList className="grid w-full grid-cols-5">
          <TabsTrigger value="general" className="flex items-center gap-2">
            <SettingsIcon className="h-4 w-4" />
            General
          </TabsTrigger>
          <TabsTrigger value="ai" className="flex items-center gap-2">
            <Bot className="h-4 w-4" />
            AI Preferences
          </TabsTrigger>
          <TabsTrigger value="privacy" className="flex items-center gap-2">
            <Shield className="h-4 w-4" />
            Privacy
          </TabsTrigger>
          <TabsTrigger value="sync" className="flex items-center gap-2">
            <Cloud className="h-4 w-4" />
            Sync
          </TabsTrigger>
          <TabsTrigger value="integrations" className="flex items-center gap-2">
            <Link className="h-4 w-4" />
            Integrations
          </TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">Application Preferences</CardTitle>
              <CardDescription>Customize your CRM experience</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label className="text-foreground">Dark Mode</Label>
                  <p className="text-sm text-muted-foreground">Switch between light and dark themes</p>
                </div>
                <Switch />
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label className="text-foreground">Language</Label>
                  <p className="text-sm text-muted-foreground">Select your preferred language</p>
                </div>
                <Select defaultValue="en">
                  <SelectTrigger className="w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="en">English</SelectItem>
                    <SelectItem value="es">Español</SelectItem>
                    <SelectItem value="fr">Français</SelectItem>
                    <SelectItem value="de">Deutsch</SelectItem>
                    <SelectItem value="it">Italiano</SelectItem>
                    <SelectItem value="pt">Português</SelectItem>
                    <SelectItem value="zh">中文</SelectItem>
                    <SelectItem value="ja">日本語</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Separator />
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label className="text-foreground">Table Pagination</Label>
                  <p className="text-sm text-muted-foreground">Number of items per page in tables</p>
                </div>
                <Select defaultValue="25">
                  <SelectTrigger className="w-20">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="10">10</SelectItem>
                    <SelectItem value="25">25</SelectItem>
                    <SelectItem value="50">50</SelectItem>
                    <SelectItem value="100">100</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ai" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">AI Model Configuration</CardTitle>
              <CardDescription>Choose which AI model to use for all AI-powered features</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label className="text-foreground">AI Model</Label>
                  <Select value={selectedModel} onValueChange={setSelectedModel}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {aiModels.map((model) => (
                        <SelectItem key={model.id} value={model.id}>
                          <div className="flex items-center gap-2">
                            <span>{model.name}</span>
                            <Badge 
                              variant={model.type === 'embedded' ? 'default' : 'outline'}
                              className={model.type === 'embedded' ? 'bg-green-600 text-white' : 'border-amber-400 text-amber-600'}
                            >
                              {model.type}
                            </Badge>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-sm text-muted-foreground">
                    {getSelectedModel(selectedModel)?.description}
                  </p>
                </div>

                {isExternalModel(selectedModel) && (
                  <div className="space-y-2">
                    <Label className="text-foreground flex items-center gap-2">
                      <Key className="h-4 w-4" />
                      API Key *
                    </Label>
                    <Input
                      type="password"
                      value={modelApiKey}
                      onChange={(e) => setModelApiKey(e.target.value)}
                      placeholder="Enter your API key"
                      className="bg-blue-accent/10 border-blue-500/30 focus:border-blue-500"
                    />
                    <p className="text-xs text-muted-foreground">
                      Required for external models. Your API key is stored securely and encrypted.
                    </p>
                  </div>
                )}
              </div>

              <div className="flex justify-end pt-4">
                <Button className="btn-blue">
                  Save AI Configuration
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="privacy" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">Data Privacy</CardTitle>
              <CardDescription>Control how your data is used and analyzed</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label className="text-foreground">Analytics Collection</Label>
                  <p className="text-sm text-muted-foreground">Help improve our services by sharing anonymous usage data</p>
                </div>
                <Switch defaultChecked />
              </div>
              
              <div className="mt-4 p-4 bg-muted/50 rounded-lg">
                <h4 className="text-sm font-medium mb-2 text-foreground">What data do we collect?</h4>
                <ul className="text-sm text-muted-foreground space-y-1">
                  <li>• Feature usage statistics</li>
                  <li>• Performance metrics</li>
                  <li>• Error reports (anonymized)</li>
                  <li>• User interface interactions</li>
                </ul>
                <p className="text-xs text-muted-foreground mt-2">
                  No personal contact information or sensitive data is ever collected.
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="sync" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">Cloud Synchronization</CardTitle>
              <CardDescription>Keep your data synchronized across devices</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="flex items-center justify-center w-10 h-10 rounded-full bg-blue-accent">
                    <Wifi className="h-5 w-5 text-blue" />
                  </div>
                  <div>
                    <Label className="text-foreground">Sync Status</Label>
                    <p className="text-sm text-muted-foreground">Connected and syncing</p>
                  </div>
                </div>
                <Badge className="btn-blue">Online</Badge>
              </div>
              
              <Separator />
              
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label className="text-foreground">Auto Sync</Label>
                    <p className="text-sm text-muted-foreground">Automatically sync changes in real-time</p>
                  </div>
                  <Switch defaultChecked />
                </div>
                
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label className="text-foreground">Sync Frequency</Label>
                    <p className="text-sm text-muted-foreground">How often to sync when auto sync is off</p>
                  </div>
                  <Select defaultValue="15min">
                    <SelectTrigger className="w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="5min">5 minutes</SelectItem>
                      <SelectItem value="15min">15 minutes</SelectItem>
                      <SelectItem value="30min">30 minutes</SelectItem>
                      <SelectItem value="1hour">1 hour</SelectItem>
                      <SelectItem value="manual">Manual only</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <Label className="text-foreground">Conflict Resolution</Label>
                    <p className="text-sm text-muted-foreground">How to handle sync conflicts</p>
                  </div>
                  <Select defaultValue="prompt">
                    <SelectTrigger className="w-40">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="prompt">Ask me</SelectItem>
                      <SelectItem value="local">Local wins</SelectItem>
                      <SelectItem value="remote">Remote wins</SelectItem>
                      <SelectItem value="latest">Latest wins</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              
              <Separator />
              
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <Label className="text-foreground">Manual Sync</Label>
                  <Button variant="outline" size="sm" className="border-blue text-blue hover:bg-blue-accent">
                    <RefreshCw className="h-4 w-4 mr-2" />
                    Sync Now
                  </Button>
                </div>
                
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="text-foreground">Last sync</span>
                    <span className="text-muted-foreground">2 minutes ago</span>
                  </div>
                  <Progress value={100} className="h-2" />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">Sync History</CardTitle>
              <CardDescription>Recent synchronization activity</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                <div className="flex items-center gap-3 p-3 border rounded-lg">
                  <CheckCircle className="h-5 w-5 text-green-600" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-foreground">Contacts synchronized</p>
                    <p className="text-xs text-muted-foreground">2 minutes ago</p>
                  </div>
                  <Badge variant="secondary">15 items</Badge>
                </div>
                
                <div className="flex items-center gap-3 p-3 border rounded-lg">
                  <CheckCircle className="h-5 w-5 text-green-600" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-foreground">Companies synchronized</p>
                    <p className="text-xs text-muted-foreground">5 minutes ago</p>
                  </div>
                  <Badge variant="secondary">3 items</Badge>
                </div>
                
                <div className="flex items-center gap-3 p-3 border rounded-lg">
                  <AlertCircle className="h-5 w-5 text-yellow-600" />
                  <div className="flex-1">
                    <p className="text-sm font-medium text-foreground">Sync conflict resolved</p>
                    <p className="text-xs text-muted-foreground">1 hour ago</p>
                  </div>
                  <Badge variant="outline">1 conflict</Badge>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">Storage & Backup</CardTitle>
              <CardDescription>Manage your cloud storage and backups</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span className="text-foreground">Storage used</span>
                  <span className="text-foreground">2.3 GB of 10 GB</span>
                </div>
                <Progress value={23} className="h-2" />
              </div>
              
              <Separator />
              
              <div className="flex items-center justify-between">
                <div className="space-y-0.5">
                  <Label className="text-foreground">Automatic Backups</Label>
                  <p className="text-sm text-muted-foreground">Create daily backups of your data</p>
                </div>
                <Switch defaultChecked />
              </div>
              
              <div className="space-y-2">
                <Label className="text-foreground">Backup Retention</Label>
                <Select defaultValue="30days">
                  <SelectTrigger className="w-32">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="7days">7 days</SelectItem>
                    <SelectItem value="30days">30 days</SelectItem>
                    <SelectItem value="90days">90 days</SelectItem>
                    <SelectItem value="1year">1 year</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              
              <Button variant="outline" className="w-full border-blue text-blue hover:bg-blue-accent">
                Create Backup Now
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="integrations" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">Connected Services</CardTitle>
              <CardDescription>Manage your third-party integrations</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between p-3 border rounded-lg">
                <div className="flex items-center gap-3">
                  <Github className="h-8 w-8 text-foreground" />
                  <div>
                    <h4 className="text-foreground">GitHub</h4>
                    <p className="text-sm text-muted-foreground">Import contacts from repositories</p>
                  </div>
                </div>
                <Badge className="btn-blue">Connected</Badge>
              </div>
              
              <div className="flex items-center justify-between p-3 border rounded-lg">
                <div className="flex items-center gap-3">
                  <Mail className="h-8 w-8 text-foreground" />
                  <div>
                    <h4 className="text-foreground">Gmail</h4>
                    <p className="text-sm text-muted-foreground">Sync email contacts</p>
                  </div>
                </div>
                <Button variant="outline" size="sm" className="border-blue text-blue hover:bg-blue-accent">Connect</Button>
              </div>
              
              <div className="flex items-center justify-between p-3 border rounded-lg">
                <div className="flex items-center gap-3">
                  <Slack className="h-8 w-8 text-foreground" />
                  <div>
                    <h4 className="text-foreground">Slack</h4>
                    <p className="text-sm text-muted-foreground">Import team members</p>
                  </div>
                </div>
                <Button variant="outline" size="sm" className="border-blue text-blue hover:bg-blue-accent">Connect</Button>
              </div>
              
              <div className="flex items-center justify-between p-3 border rounded-lg">
                <div className="flex items-center gap-3">
                  <Chrome className="h-8 w-8 text-foreground" />
                  <div>
                    <h4 className="text-foreground">LinkedIn</h4>
                    <p className="text-sm text-muted-foreground">Import professional contacts</p>
                  </div>
                </div>
                <Badge className="btn-blue">Connected</Badge>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-foreground">API Access</CardTitle>
              <CardDescription>Manage API keys and webhooks</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label className="text-foreground">API Key</Label>
                <div className="flex gap-2">
                  <Input value="crm_key_••••••••••••••••" readOnly />
                  <Button variant="outline" className="border-blue text-blue hover:bg-blue-accent">Regenerate</Button>
                </div>
              </div>
              <div className="space-y-2">
                <Label className="text-foreground">Webhook URL</Label>
                <Input placeholder="https://your-app.com/webhook" />
              </div>
              <Button className="btn-blue">Save Webhook</Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}