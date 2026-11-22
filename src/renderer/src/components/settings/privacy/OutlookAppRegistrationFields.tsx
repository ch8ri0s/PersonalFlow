// SPDX-License-Identifier: EUPL-1.2
/**
 * OutlookAppRegistrationFields — the Microsoft application (client) id and
 * optional tenant, asked for inside the approval dialog before Outlook is
 * connected. The id is not fixed at build time: it comes from this approval.
 *
 * Purely presentational and controlled — the dialog owns the values.
 */
import { FC, useId } from 'react';
import { Input, Label } from '../../../ui';
import { useTranslation } from '../../../hooks/app/useTranslation';
import {
  isValidOutlookClientId,
  type ConnectSetupValues,
} from '../../../hooks/privacy/connectSetup';

export interface OutlookAppRegistrationFieldsProps {
  values: ConnectSetupValues;
  disabled: boolean;
  onChange: (values: ConnectSetupValues) => void;
}

export const OutlookAppRegistrationFields: FC<
  OutlookAppRegistrationFieldsProps
> = ({ values, disabled, onChange }) => {
  const { tSettings } = useTranslation();
  const clientIdInputId = useId();
  const clientIdErrorId = useId();
  const tenantInputId = useId();
  const tenantHelpId = useId();
  const showInvalid =
    values.clientId.trim() !== '' && !isValidOutlookClientId(values.clientId);

  return (
    <section
      className="space-y-3 rounded-md border p-3"
      data-testid="outlook-app-registration"
    >
      <div>
        <h4 className="text-sm font-semibold">
          {tSettings('consentDialog.outlookSetup.title')}
        </h4>
        <p className="text-xs text-muted-foreground">
          {tSettings('consentDialog.outlookSetup.description')}
        </p>
      </div>
      <div className="space-y-1">
        <Label htmlFor={clientIdInputId}>
          {tSettings('consentDialog.outlookSetup.clientIdLabel')}
        </Label>
        <Input
          id={clientIdInputId}
          value={values.clientId}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          placeholder={tSettings(
            'consentDialog.outlookSetup.clientIdPlaceholder'
          )}
          aria-invalid={showInvalid}
          aria-describedby={showInvalid ? clientIdErrorId : undefined}
          onChange={(event) =>
            onChange({ ...values, clientId: event.target.value })
          }
          data-testid="outlook-app-registration-client-id"
        />
        {showInvalid && (
          <p
            id={clientIdErrorId}
            className="text-xs text-destructive"
            data-testid="outlook-app-registration-client-id-invalid"
          >
            {tSettings('consentDialog.outlookSetup.clientIdInvalid')}
          </p>
        )}
      </div>
      <div className="space-y-1">
        <Label htmlFor={tenantInputId}>
          {tSettings('consentDialog.outlookSetup.tenantLabel')}
        </Label>
        <Input
          id={tenantInputId}
          value={values.tenant}
          disabled={disabled}
          autoComplete="off"
          spellCheck={false}
          aria-describedby={tenantHelpId}
          onChange={(event) =>
            onChange({ ...values, tenant: event.target.value })
          }
          data-testid="outlook-app-registration-tenant"
        />
        <p id={tenantHelpId} className="text-xs text-muted-foreground">
          {tSettings('consentDialog.outlookSetup.tenantHelp')}
        </p>
      </div>
    </section>
  );
};

export default OutlookAppRegistrationFields;
