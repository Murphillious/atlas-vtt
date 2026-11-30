import React from 'react';
import { Layers2 } from 'lucide-react';
import { Button } from '../../primitives/button';
import { LabelTooltip } from '../../primitives/tooltip';
import { t } from '../../../../i18n';

/** Switches a token between art cropped to its ring and art that rises over the ring's top half. */
export function TokenPopOutToggle({ value, onChange, label, disabled = false }: {
  value: boolean;
  onChange: (value: boolean) => void;
  label: string;
  disabled?: boolean;
}): React.JSX.Element {
  return (
    <LabelTooltip label={t('creator.popOutHint')} multiline describe>
      <Button variant={value ? 'secondary' : 'outline'} className="atlas-token-ring-toggle" role="switch" aria-checked={value} aria-label={label} disabled={disabled} onClick={() => onChange(!value)}>
        <Layers2 /><span>{t('creator.popOut')}</span>
      </Button>
    </LabelTooltip>
  );
}
