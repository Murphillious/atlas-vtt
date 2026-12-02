import type { StoreApi } from 'zustand';
import { t } from '../i18n';
import type { ViewAtlasState } from '../storeFactory';
import { backdropGradients, backdropImages } from '../tokenRings/backdrop';
import { ringColors } from '../tokenRings/ringColors';
import { ringStyleOf, ringStyles } from '../tokenRings/ringStyleRegistry';
import { CLASSIC_RING_ID } from '../tokenRings/ringStyles';
import type { TokenEntity } from '../types';
import type { TokenUpdates } from '../types/viewState';
import type { ChoicesAction } from './selectionActions';

/**
 * How the tokens are framed: their ring's style, its colour and what fills the disc behind
 * transparent art. `token` decides what is ticked; a choice is one store write for all of
 * `targets`, so one undo step.
 */
export function tokenFramingActions(store: StoreApi<ViewAtlasState>, token: TokenEntity, targets: readonly string[]): ChoicesAction[] {
  const change = (changes: TokenUpdates): void => store.getState().updateTokens(targets.map((id) => ({ id, changes })));
  const ringStyle = ringStyleOf(token.ringStyleId);
  // A row that opens a submenu cannot be disabled, so the choices that do not apply are
  const tintable = ringStyle.kind === 'tint';
  const framed = token.showRing !== false;
  const backdrops = [
    { name: t('creator.backdropNone'), value: undefined },
    ...backdropGradients(),
    ...backdropImages(),
    ...ringColors().flatMap((color) => (color.value === null ? [] : [{ name: color.name, value: color.value }])),
  ];
  return [
    {
      // The classic ring is no style, so it removes the field
      kind: 'choices', id: 'ring-style', enabled: true, label: t('token.ringStyle'), icon: 'circle-dot',
      choices: ringStyles().map((style) => ({
        type: 'item' as const,
        label: style.name,
        checked: style.id === ringStyle.id,
        onClick: () => change({ ringStyleId: style.id === CLASSIC_RING_ID ? undefined : style.id }),
      })),
    },
    {
      // A fixed design takes no colour
      kind: 'choices', id: 'ring', enabled: tintable, label: t('token.ringColor'), icon: 'circle',
      choices: ringColors().map((color) => ({
        type: 'item' as const,
        label: color.name,
        ...(!tintable && { disabled: true }),
        checked: color.value === token.ringColor || (color.value === null && !token.ringColor),
        onClick: () => change({ ringColor: color.value ?? undefined }),
      })),
    },
    {
      // Only a framed token has a disc to fill
      kind: 'choices', id: 'backdrop', enabled: framed, label: t('creator.backdrop'), icon: 'image',
      choices: backdrops.map((backdrop) => ({
        type: 'item' as const,
        label: backdrop.name,
        ...(!framed && { disabled: true }),
        checked: backdrop.value === token.backdrop,
        onClick: () => change({ backdrop: backdrop.value }),
      })),
    },
  ];
}
