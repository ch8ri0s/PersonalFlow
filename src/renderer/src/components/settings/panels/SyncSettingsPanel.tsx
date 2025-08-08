import React, { FC } from 'react';
import { Cloud } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../ui/card';

const SyncSettingsPanel: FC = () => {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Cloud className="h-5 w-5" />
          Cloud Synchronization
        </CardTitle>
        <CardDescription>
          Sync your data across multiple devices using cloud storage
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="text-center py-8">
          <Cloud className="h-16 w-16 mx-auto text-muted-foreground mb-4" />
          <p className="text-lg font-medium text-muted-foreground mb-2">Coming soon</p>
          <p className="text-sm text-muted-foreground">
            Cloud synchronization will be available in a future update
          </p>
        </div>
      </CardContent>
    </Card>
  );
};

export default SyncSettingsPanel;