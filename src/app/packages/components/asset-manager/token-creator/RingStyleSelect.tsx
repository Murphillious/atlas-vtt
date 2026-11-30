import React from 'react';
import { ObsidianMenuDropdown } from '../../shared/ObsidianMenuDropdown';
import { ringStyleOf } from '../../../../tokenRings/ringStyleRegistry';
import { CLASSIC_RING_ID } from '../../../../tokenRings/ringStyles';
import { useRingStyles } from '../../../../tokenRings/useRingStyles';

/** Picks the ring a token is framed in; `value` is the style's id, undefined the classic ring. */
export function RingStyleSelect({ value, onChange, className, disabled = false }: {
  value: string | undefined;
  onChange: (ringStyleId: string | undefined) => void;
  className?: string;
  disabled?: boolean;
}): React.JSX.Element {
  const styles = useRingStyles();
  const options: Record<string, string> = Object.fromEntries(styles.map((style) => [style.id, style.name]));
  return (
    <ObsidianMenuDropdown
      {...(className && { className })}
      value={ringStyleOf(value).id}
      options={options}
      disabled={disabled}
      onChange={(next) => onChange(next === CLASSIC_RING_ID ? undefined : next)}
    />
  );
}
