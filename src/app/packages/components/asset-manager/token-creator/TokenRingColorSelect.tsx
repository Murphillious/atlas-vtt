import React, { useState } from 'react';
import { ObsidianMenuDropdown } from '../../shared/ObsidianMenuDropdown';
import { LabelTooltip } from '../../primitives/tooltip';
import { t } from '../../../../i18n';
import { CUSTOM_RING_COLOR_START, isCustomRingColor, readRingColor, ringColors } from '../../../../tokenRings/ringColors';

const OWN = 'default';
const CUSTOM = 'custom';

/**
 * Picks the colour of a ring that takes one: the ring's own, one of the colours a placed token's
 * menu offers, or any colour from the system picker beside the dropdown. Undefined is the ring's own.
 */
export function TokenRingColorSelect({ value, onChange, label, disabled = false }: {
  value: string | undefined;
  onChange: (ringColor: string | undefined) => void;
  label: string;
  disabled?: boolean;
}): React.JSX.Element {
  const labelId = React.useId();
  const color = readRingColor(value);
  // "Custom" chosen over a quick pick keeps that colour, so only this choice tells the two apart.
  const [customChosen, setCustomChosen] = useState(false);
  const custom = color !== undefined && (customChosen || isCustomRingColor(color));
  const options: Record<string, string> = {
    ...Object.fromEntries(ringColors().map((quick) => (quick.value === null ? [OWN, t('creator.ringColorDefault')] : [quick.value, quick.name]))),
    [CUSTOM]: t('creator.ringColorCustom'),
  };

  const pick = (next: string): void => {
    setCustomChosen(next === CUSTOM);
    if (next === CUSTOM) onChange(color ?? CUSTOM_RING_COLOR_START);
    else onChange(next === OWN ? undefined : next);
  };

  return (
    <div className="atlas-token-card__color-pick">
      <span id={labelId} hidden>{label}</span>
      <span className="atlas-token-card__color-select">
        <ObsidianMenuDropdown className="atlas-setting-dropdown" labelledBy={labelId} value={custom ? CUSTOM : color ?? OWN} options={options} disabled={disabled} onChange={pick} />
      </span>
      {custom && !disabled && (
        <LabelTooltip label={t('creator.ringColorPick')}>
          <input type="color" className="atlas-swatch atlas-swatch--picker" aria-label={t('creator.ringColorPick')} value={color} onChange={(event) => onChange(readRingColor(event.target.value))} />
        </LabelTooltip>
      )}
    </div>
  );
}
