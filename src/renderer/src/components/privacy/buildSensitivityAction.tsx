// SPDX-License-Identifier: EUPL-1.2
/**
 * Story 72.1: the detail-page header action for the "Keep private from AI
 * assistants" control, shared by the contact and company headers. The
 * custom `render` replaces the default button with the popover control.
 */
import { Lock } from 'lucide-react';
import type { DetailPageHeaderAction } from '../DetailPage/DetailPageHeader';
import type { SensitivityEntityKind } from '../../hooks/domain/useEntitySensitivity';
import { EntitySensitivityControl } from './EntitySensitivityControl';

type Translate = (key: string, options?: Record<string, unknown>) => string;

export const buildSensitivityAction = (
  t: Translate,
  entityId: string,
  entityKind: SensitivityEntityKind
): DetailPageHeaderAction => ({
  label: t('aiPrivacy.toggleLabel'),
  ariaLabel: t('aiPrivacy.toggleLabel'),
  icon: <Lock className="h-4 w-4" aria-hidden="true" />,
  // The popover trigger handles activation; the header never calls this.
  onClick: () => undefined,
  'data-testid': `${entityKind}-sensitivity-action`,
  render: () => (
    <EntitySensitivityControl
      entityId={entityId}
      entityKind={entityKind}
      data-testid={`${entityKind}-sensitivity-trigger`}
    />
  ),
});
