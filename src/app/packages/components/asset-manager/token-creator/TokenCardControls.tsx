import React from 'react';
import { t } from '../../../../i18n';
import { readPopOutReach } from '../../../../tokenRings/popOut';
import { ringStyleOf } from '../../../../tokenRings/ringStyleRegistry';
import { RingStyleSelect } from './RingStyleSelect';
import { TokenBackdropSelect } from './TokenBackdropSelect';
import { TokenPopOutToggle } from './TokenPopOutToggle';
import { TokenRingColorSelect } from './TokenRingColorSelect';
import { TokenRingToggle } from './TokenRingToggle';
import { TokenSizeSelect } from './TokenSizeSelect';
import type { TokenPreview, TokenPreviewPatch } from './types';

/** How a token preview is framed and how large its token is: the controls of a token's card. */
export function TokenCardControls({ preview, onChange }: {
  preview: TokenPreview;
  onChange: (patch: TokenPreviewPatch) => void;
}): React.JSX.Element {
  return (
    <>
      <TokenRingToggle label={t('creator.toggleRingFor', { name: preview.name })} value={preview.showRing !== false} onChange={showRing => onChange({ showRing })} />
      <RingStyleSelect className="atlas-setting-dropdown" value={preview.ringStyleId} disabled={preview.showRing === false} onChange={ringStyleId => onChange({ ringStyleId })} />
      <TokenRingColorSelect label={t('creator.ringColorFor', { name: preview.name })} value={preview.ringColor} disabled={preview.showRing === false || ringStyleOf(preview.ringStyleId).kind !== 'tint'} onChange={ringColor => onChange({ ringColor })} />
      <TokenPopOutToggle label={t('creator.popOutFor', { name: preview.name })} value={preview.popOut === true} disabled={preview.showRing === false} onChange={popOut => onChange({ popOut })} reach={readPopOutReach(preview.popOutReach)} onReachChange={popOutReach => onChange({ popOutReach })} />
      <TokenBackdropSelect label={t('creator.backdropFor', { name: preview.name })} value={preview.backdrop} disabled={preview.showRing === false} onChange={backdrop => onChange({ backdrop })} />
      <TokenSizeSelect className="atlas-setting-dropdown" value={preview.size} onChange={size => onChange({ size })} />
    </>
  );
}
