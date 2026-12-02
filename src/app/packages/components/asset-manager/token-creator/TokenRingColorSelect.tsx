import React from 'react';
import { ObsidianMenuDropdown } from '../../shared/ObsidianMenuDropdown';
import { t } from '../../../../i18n';
import { ringColors } from '../../../../tokenRings/ringColors';

const OWN = 'default';

/** Picks the colour of a ring that takes one, from the colours a placed token's menu offers; undefined is the ring's own. */
export function TokenRingColorSelect({ value, onChange, label, disabled = false }: {
  value: string | undefined;
  onChange: (ringColor: string | undefined) => void;
  label: string;
  disabled?: boolean;
}): React.JSX.Element {
  const labelId = React.useId();
  const options: Record<string, string> = Object.fromEntries(
    ringColors().map((color) => (color.value === null ? [OWN, t('creator.ringColorDefault')] : [color.value, color.name])),
  );
  return (
    <>
      <span id={labelId} hidden>{label}</span>
      <ObsidianMenuDropdown className="atlas-setting-dropdown" labelledBy={labelId} value={value !== undefined && value in options ? value : OWN} options={options} disabled={disabled} onChange={(next) => onChange(next === OWN ? undefined : next)} />
    </>
  );
}
