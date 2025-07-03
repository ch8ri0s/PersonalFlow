import React, { useState } from 'react';
import { Sparkles, Loader2 } from 'lucide-react';
import { Button } from './ui/button';
import { Progress } from './ui/progress';
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogFooter, 
  DialogHeader, 
  DialogTitle 
} from './ui/dialog';

interface CompanyEnhancementModalProps {
  isOpen: boolean;
  onClose: () => void;
  company: {
    id: string;
    name: string;
    website?: string;
    industry?: string;
  };
  onEnhancementComplete: (results: any[]) => void;
}

const CompanyEnhancementModal: React.FC<CompanyEnhancementModalProps> = ({
  isOpen,
  onClose,
  company,
  onEnhancementComplete
}) => {
  const [isEnhancing, setIsEnhancing] = useState(false);
  const [progress, setProgress] = useState(0);

  const handleStartEnhancement = async () => {
    setIsEnhancing(true);
    
    // Simulate enhancement process
    for (let i = 0; i <= 100; i += 10) {
      setProgress(i);
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    
    setIsEnhancing(false);
    onEnhancementComplete([]);
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-5 w-5" />
            Enhance {company.name}
          </DialogTitle>
          <DialogDescription>
            Gather and enrich company information automatically
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {isEnhancing ? (
            <div className="space-y-4">
              <div className="text-center">
                <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" />
                <p>Enhancing company data...</p>
              </div>
              <Progress value={progress} className="w-full" />
              <p className="text-sm text-muted-foreground text-center">
                {progress}% complete
              </p>
            </div>
          ) : (
            <div className="text-center py-8">
              <Sparkles className="h-12 w-12 mx-auto mb-4 text-blue-500" />
              <h3 className="text-lg font-semibold mb-2">Ready to Enhance</h3>
              <p className="text-sm text-gray-600 dark:text-gray-400">
                We couldn&apos;t find any additional information for this company.
              </p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button 
            onClick={handleStartEnhancement}
            disabled={isEnhancing}
          >
            {isEnhancing ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Enhancing...
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4 mr-2" />
                Start Enhancement
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default CompanyEnhancementModal;
