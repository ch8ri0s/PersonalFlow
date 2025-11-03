import React from 'react';
import {
  User,
  Loader2,
  RefreshCw,
  CheckCircle,
  XCircle,
  AlertTriangle,
  ExternalLink,
  Calendar,
  Clock,
} from 'lucide-react';
import {
  Button,
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  Badge,
  Avatar,
  AvatarImage,
  AvatarFallback,
  Alert,
  AlertDescription,
} from '../../ui';
import { Contact } from '../../types/contacts';
import { useTranslation } from '../../hooks/useTranslation';

interface ContactEnhancementPanelProps {
  contact: Contact | null;
  loadingProfile: boolean;
  lastEnhanced: Date | null;
  debugInfo: string[];
  error: string | null;
  onLoadContact: () => Promise<void>;
  onEnhanceContact: () => Promise<void>;
  selectedContactId?: string;
}

const ContactEnhancementPanel: React.FC<ContactEnhancementPanelProps> = ({
  contact,
  loadingProfile,
  lastEnhanced,
  debugInfo,
  error,
  onLoadContact,
  onEnhanceContact,
  selectedContactId,
}) => {
  const { tIntelligence, tContacts, tCommon } = useTranslation();

  if (!selectedContactId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-sm font-medium flex items-center">
            <User className="h-4 w-4 mr-2" />
            {tIntelligence('contactEnhancement')}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-center py-8">
            <User className="h-8 w-8 text-gray-400 mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">
              {tIntelligence('selectContactForEnhancement')}
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium flex items-center">
          <User className="h-4 w-4 mr-2" />
          {tIntelligence('contactEnhancement')}
          {contact && (
            <Badge variant="outline" className="ml-2">
              {contact.first_name} {contact.last_name}
            </Badge>
          )}
        </CardTitle>
        <div className="flex items-center space-x-2">
          <Button
            onClick={onLoadContact}
            disabled={loadingProfile}
            size="sm"
            variant="outline"
          >
            {loadingProfile ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            {tIntelligence('refresh')}
          </Button>
          <Button
            onClick={onEnhanceContact}
            disabled={loadingProfile || !contact}
            size="sm"
          >
            {loadingProfile ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ExternalLink className="h-4 w-4" />
            )}
            {tCommon('enhance')}
          </Button>
        </div>
      </CardHeader>

      <CardContent>
        {error && (
          <Alert className="mb-4">
            <XCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {loadingProfile && (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-6 w-6 animate-spin mr-2" />
            <span className="text-muted-foreground">
              {tIntelligence('loadingContactData')}
            </span>
          </div>
        )}

        {!loadingProfile && !contact && (
          <div className="text-center py-8">
            <AlertTriangle className="h-8 w-8 text-yellow-500 mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">
              {tIntelligence('contactNotFoundOrFailed')}
            </p>
          </div>
        )}

        {!loadingProfile && contact && (
          <div className="space-y-4">
            {/* Contact Overview */}
            <div className="flex items-start space-x-3 p-4 bg-[var(--surface-subtle)] dark:bg-[var(--surface-subtle-dark)] rounded-[var(--radius-lg)]">
              <Avatar className="h-12 w-12">
                <AvatarImage src="" />
                <AvatarFallback>
                  {(contact.first_name?.[0] || '') +
                    (contact.last_name?.[0] || '')}
                </AvatarFallback>
              </Avatar>

              <div className="flex-1 min-w-0">
                <h3 className="text-sm font-medium">
                  {contact.first_name} {contact.last_name}
                </h3>
                <div className="text-xs text-muted-foreground space-y-1 mt-1">
                  {contact.email && <p className="truncate">{contact.email}</p>}
                  {contact.company && (
                    <p className="truncate">{contact.company}</p>
                  )}
                  {contact.job_title && (
                    <p className="truncate">{contact.job_title}</p>
                  )}
                  {contact.phone && <p className="truncate">{contact.phone}</p>}
                </div>
              </div>
            </div>

            {/* Enhancement Status */}
            <div className="space-y-2">
              <h4 className="text-sm font-medium">{tIntelligence('enhancementStatus')}</h4>

              {lastEnhanced ? (
                <div className="flex items-center space-x-2 text-sm text-[var(--color-success-600)]">
                  <CheckCircle className="h-4 w-4" />
                  <span>
                    {tIntelligence('lastEnhancedDate', { date: lastEnhanced.toLocaleDateString() })}
                  </span>
                  <Clock className="h-4 w-4" />
                  <span>{lastEnhanced.toLocaleTimeString()}</span>
                </div>
              ) : (
                <div className="flex items-center space-x-2 text-sm text-muted-foreground">
                  <Calendar className="h-4 w-4" />
                  <span>{tIntelligence('notYetEnhanced')}</span>
                </div>
              )}
            </div>

            {/* Contact Fields Analysis */}
            <div className="space-y-2">
              <h4 className="text-sm font-medium">{tIntelligence('dataCompleteness')}</h4>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="flex items-center justify-between">
                  <span>{tIntelligence('nameField')}</span>
                  <Badge
                    variant={
                      contact.first_name && contact.last_name
                        ? 'default'
                        : 'outline'
                    }
                  >
                    {contact.first_name && contact.last_name
                      ? tIntelligence('complete')
                      : tIntelligence('partial')}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span>{tContacts('email')}:</span>
                  <Badge variant={contact.email ? 'default' : 'outline'}>
                    {contact.email ? tIntelligence('present') : tIntelligence('missing')}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span>{tContacts('company')}:</span>
                  <Badge variant={contact.company ? 'default' : 'outline'}>
                    {contact.company ? tIntelligence('present') : tIntelligence('missing')}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span>{tIntelligence('titleField')}</span>
                  <Badge variant={contact.job_title ? 'default' : 'outline'}>
                    {contact.job_title ? tIntelligence('present') : tIntelligence('missing')}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span>{tContacts('phone')}:</span>
                  <Badge variant={contact.phone ? 'default' : 'outline'}>
                    {contact.phone ? tIntelligence('present') : tIntelligence('missing')}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span>{tContacts('notes')}:</span>
                  <Badge variant={contact.notes ? 'default' : 'outline'}>
                    {contact.notes ? tIntelligence('present') : tIntelligence('missing')}
                  </Badge>
                </div>
              </div>
            </div>

            {/* Enhancement Opportunities */}
            <div className="space-y-2">
              <h4 className="text-sm font-medium">{tIntelligence('enhancementOpportunities')}</h4>
              <div className="space-y-1 text-xs">
                {!contact.company && (
                  <div className="flex items-center space-x-2 text-[var(--color-brand-600)]">
                    <ExternalLink className="h-3 w-3" />
                    <span>
                      {tIntelligence('companyEnhancementViaLinkedIn')}
                    </span>
                  </div>
                )}
                {!contact.job_title && (
                  <div className="flex items-center space-x-2 text-[var(--color-brand-600)]">
                    <ExternalLink className="h-3 w-3" />
                    <span>{tIntelligence('jobTitleEnhancementViaLinkedIn')}</span>
                  </div>
                )}
                {!contact.phone && (
                  <div className="flex items-center space-x-2 text-[var(--color-brand-600)]">
                    <ExternalLink className="h-3 w-3" />
                    <span>
                      {tIntelligence('phoneAvailableViaProfiles')}
                    </span>
                  </div>
                )}
                {contact.company && contact.first_name && contact.last_name && (
                  <div className="flex items-center space-x-2 text-[var(--color-success-600)]">
                    <CheckCircle className="h-3 w-3" />
                    <span>{tIntelligence('readyForEnhancement')}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Debug Information */}
            {debugInfo.length > 0 && (
              <div className="space-y-2">
                <h4 className="text-sm font-medium">{tIntelligence('debugInfo')}</h4>
                <div className="bg-[var(--color-gray-100)] dark:bg-[var(--color-gray-800)] p-2 rounded-[var(--radius-sm)] text-xs font-mono space-y-1 max-h-32 overflow-y-auto">
                  {debugInfo.map((info, index) => (
                    <div key={index} className="text-[var(--color-gray-600)]">
                      {info}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default ContactEnhancementPanel;
