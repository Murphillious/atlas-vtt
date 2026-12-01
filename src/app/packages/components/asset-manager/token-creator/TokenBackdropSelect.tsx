import React, { useContext, useRef } from 'react';
import { AtlasUIContext } from '../../../../react/root/AtlasUIContext';
import { ObsidianMenuDropdown } from '../../shared/ObsidianMenuDropdown';
import { LabelTooltip } from '../../primitives/tooltip';
import { t } from '../../../../i18n';
import { BackdropImages } from '../../../../services/tokenRings/BackdropImages';
import { backdropGradients, backdropOf, DEFAULT_BACKDROP_COLOR, isBackdropColor } from '../../../../tokenRings/backdrop';
import { useBackdropImages } from '../../../../tokenRings/useBackdropImages';
import { showNotice } from '../../../../ui/notice';

const NONE = 'none';
const COLOR = 'color';
const ADD_IMAGE = 'add-image';

/**
 * Picks what fills a token's disc behind transparent art: nothing, a colour, one of Atlas'
 * gradients or an image from the vault's backdrop folder, to which "Add image…" adds one.
 * `value` is what the token stores (`tokenRings/backdrop.ts`).
 */
export function TokenBackdropSelect({ value, onChange, label, disabled = false }: {
  value: string | undefined;
  onChange: (backdrop: string | undefined) => void;
  label: string;
  disabled?: boolean;
}): React.JSX.Element {
  // A card shown outside Atlas' own UI has no vault to add an image to, and does not offer it
  const service = BackdropImages.forApp(useContext(AtlasUIContext)?.app);
  const images = useBackdropImages();
  const file = useRef<HTMLInputElement>(null);
  const labelId = React.useId();
  const isColor = isBackdropColor(value);
  // A backdrop that is gone (an image removed from the vault) reads as none
  const chosen = isColor ? COLOR : value !== undefined && backdropOf(value) ? value : NONE;
  const options: Record<string, string> = {
    [NONE]: t('creator.backdropNone'),
    [COLOR]: t('creator.backdropColor'),
    ...Object.fromEntries([...backdropGradients(), ...images].map((choice) => [choice.value, choice.name])),
    ...(service && { [ADD_IMAGE]: t('creator.backdropAddImage') }),
  };

  const pick = (next: string): void => {
    if (next === ADD_IMAGE) file.current?.click();
    else if (next === NONE) onChange(undefined);
    else if (next === COLOR) onChange(isColor ? value : DEFAULT_BACKDROP_COLOR);
    else onChange(next);
  };

  const addImage = async (picked: File | undefined): Promise<void> => {
    if (!picked || !service) return;
    try {
      onChange(await service.add(picked.name, picked));
    } catch (error) {
      console.error('[TokenCreator] Could not add the backdrop image:', error);
      showNotice(t('creator.backdropFailed', { name: picked.name }));
    }
  };

  return (
    <div className="atlas-token-card__backdrop-pick">
      <span id={labelId} hidden>{label}</span>
      <LabelTooltip label={t('creator.backdropHint')} multiline describe>
        <span className="atlas-token-card__backdrop-select">
          <ObsidianMenuDropdown className="atlas-setting-dropdown" labelledBy={labelId} value={chosen} options={options} disabled={disabled} onChange={pick} />
        </span>
      </LabelTooltip>
      {isColor && !disabled && (
        <LabelTooltip label={t('creator.backdropColor')}>
          <input type="color" className="atlas-swatch atlas-swatch--picker" aria-label={t('creator.backdropColor')} value={value} onChange={(event) => onChange(event.target.value)} />
        </LabelTooltip>
      )}
      <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(event) => { void addImage(event.target.files?.[0]); event.target.value = ''; }} />
    </div>
  );
}
