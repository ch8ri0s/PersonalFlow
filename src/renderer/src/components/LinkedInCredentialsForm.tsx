import React, { useState, useEffect } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Button } from './ui/button';
import { Input } from './ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from './ui/card';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from './ui/form';
import { useToast } from './ui/use-toast';
import { Loader2 } from 'lucide-react';

const credentialsSchema = z.object({
  email: z.string().email('Please enter a valid email address'),
  password: z.string().min(8, 'Password must be at least 8 characters')
});

type CredentialsFormData = z.infer<typeof credentialsSchema>;

interface LinkedInCredentialsFormProps {
  onCredentialsSaved?: () => void;
}

export function LinkedInCredentialsForm({ onCredentialsSaved }: LinkedInCredentialsFormProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [hasCredentials, setHasCredentials] = useState(false);
  const { toast } = useToast();
  
  const form = useForm<CredentialsFormData>({
    resolver: zodResolver(credentialsSchema),
    defaultValues: {
      email: '',
      password: ''
    }
  });

  useEffect(() => {
    // Check if we have credentials stored
    window.electron.invoke('linkedin:getCredentialStatus')
      .then(status => {
        setHasCredentials(status.hasCredentials);
        if (status.hasCredentials) {
          // Load email (but not password) for display
          window.electron.invoke('linkedin:getCredentials')
            .then(creds => {
              if (creds?.email) {
                form.setValue('email', creds.email);
              }
            });
        }
      });
  }, []);

  const onSubmit = async (data: CredentialsFormData) => {
    setIsLoading(true);
    try {
      const result = await window.electron.invoke('linkedin:saveCredentials', {
        email: data.email,
        password: data.password
      });

      if (result.success) {
        toast({
          title: 'Success',
          description: 'LinkedIn credentials saved successfully',
          variant: 'default'
        });
        setHasCredentials(true);
        if (onCredentialsSaved) {
          onCredentialsSaved();
        }
      } else {
        toast({
          title: 'Error',
          description: result.message || 'Failed to save credentials',
          variant: 'destructive'
        });
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: 'An unexpected error occurred',
        variant: 'destructive'
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleClearCredentials = async () => {
    setIsLoading(true);
    try {
      const result = await window.electron.invoke('linkedin:clearCredentials');
      
      if (result.success) {
        toast({
          title: 'Success',
          description: 'LinkedIn credentials cleared successfully',
          variant: 'default'
        });
        setHasCredentials(false);
        form.reset();
      } else {
        toast({
          title: 'Error',
          description: result.message || 'Failed to clear credentials',
          variant: 'destructive'
        });
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: 'An unexpected error occurred',
        variant: 'destructive'
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleTestLogin = async () => {
    setIsLoading(true);
    try {
      const result = await window.electron.invoke('linkedin:testLogin');
      
      toast({
        title: result.success ? 'Success' : 'Error',
        description: result.message,
        variant: result.success ? 'default' : 'destructive'
      });
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to test LinkedIn login',
        variant: 'destructive'
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>LinkedIn Integration</CardTitle>
        <CardDescription>
          Connect your LinkedIn account to enable profile enrichment
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>LinkedIn Email</FormLabel>
                  <FormControl>
                    <Input 
                      type="email" 
                      placeholder="your.email@example.com" 
                      {...field} 
                      disabled={isLoading}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            
            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>LinkedIn Password</FormLabel>
                  <FormControl>
                    <Input 
                      type="password" 
                      placeholder="••••••••" 
                      {...field} 
                      disabled={isLoading}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex gap-2">
              <Button type="submit" disabled={isLoading}>
                {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {hasCredentials ? 'Update Credentials' : 'Save Credentials'}
              </Button>

              {hasCredentials && (
                <>
                  <Button 
                    type="button" 
                    variant="outline" 
                    onClick={handleTestLogin}
                    disabled={isLoading}
                  >
                    {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Test Login
                  </Button>

                  <Button 
                    type="button"
                    variant="destructive"
                    onClick={handleClearCredentials}
                    disabled={isLoading}
                  >
                    {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Clear Credentials
                  </Button>
                </>
              )}
            </div>
          </form>
        </Form>
      </CardContent>
    </Card>
  );
} 