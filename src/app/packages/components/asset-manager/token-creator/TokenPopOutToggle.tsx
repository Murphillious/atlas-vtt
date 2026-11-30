import React from 'react';
import { Layers2 } from 'lucide-react';
import { Button } from '../../primitives/button';
import { Slider } from '../../primitives/slider';
import { LabelTooltip } from '../../primitives/tooltip';
import { t } from '../../../../i18n';
import { MAX_POP_OUT_REACH, MIN_POP_OUT_REACH } from '../../../../tokenRings/popOut';

/**
 * Switches a token between art cropped to its ring and art that rises over the ring, and sets how
 * far down the art it does: `reach` is a share of the preview's height, from its top.
 */
export function TokenPopOutToggle({ value, onChange, reach, onReachChange, label, disabled = false }: {
  value: boolean;
  onChange: (value: boolean) => void;
  reach: number;
  onReachChange: (reach: number) => void;
  label: string;
  disabled?: boolean;
}): React.JSX.Element {
  return (
    <>
      <LabelTooltip label={t('creator.popOutHint')} multiline describe>
        <Button variant={value ? 'secondary' : 'outline'} className="atlas-token-ring-toggle" role="switch" aria-checked={value} aria-label={label} disabled={disabled} onClick={() => onChange(!value)}>
          <Layers2 /><span>{t('creator.popOut')}</span>
        </Button>
      </LabelTooltip>
      {value && !disabled && (
        <div className="atlas-token-card__zoom">
          <LabelTooltip label={t('creator.popOutReach')}>
            <Slider value={[reach]} min={MIN_POP_OUT_REACH} max={MAX_POP_OUT_REACH} step={0.01} onValueChange={(v) => onReachChange(v[0] ?? reach)} />
          </LabelTooltip>
          <span className="atlas-token-card__reach-value">{Math.round(reach * 100)}%</span>
        </div>
      )}
    </>
  );
}
