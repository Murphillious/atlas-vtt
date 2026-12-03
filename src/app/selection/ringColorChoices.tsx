import React, { useCallback } from 'react';
import type { StoreApi } from 'zustand';
import { t } from '../i18n';
import { useColourPick } from '../pixi/lighting/useGestureTransactions';
import type { ContextMenuEntry } from '../react/components/context-menu/AtlasContextMenu';
import type { ViewAtlasState } from '../storeFactory';
import { beginHistoryTransaction, endHistoryTransaction } from '../stores/history';
import { CUSTOM_RING_COLOR_START, isCustomRingColor, readRingColor, ringColors } from '../tokenRings/ringColors';
import { openColourPicker } from '../utils/colourPicker';

interface RingColorWellProps {
  store: StoreApi<ViewAtlasState>;
  color: string;
  disabled: boolean;
  /** The row opens the picker through this. */
  picker: React.RefObject<HTMLInputElement | null>;
  onChange: (color: string) => void;
}

/** The custom row's swatch: the system colour picker's input. Every colour tried while the picker is open is one undo step. */
function RingColorWell({ store, color, disabled, picker, onChange }: RingColorWellProps): React.ReactElement {
  const onPickStart = useCallback((): void => beginHistoryTransaction(store), [store]);
  const onPickEnd = useCallback((): void => endHistoryTransaction(store), [store]);
  const input = useColourPick({ onChange, onPickStart, onPickEnd });
  const attach = useCallback((element: HTMLInputElement | null): void => {
    input.ref.current = element;
    picker.current = element;
  }, [input.ref, picker]);
  return <input ref={attach} type="color" className="atlas-ctx-color-well" tabIndex={-1} aria-hidden="true" disabled={disabled} value={color} onChange={input.onChange} />;
}

/**
 * The colours a placed token's ring is offered: the ring's own, the quick picks, and any colour
 * from the system picker. `tokenId` decides what is ticked, read as the rows are drawn, so a menu
 * that stays open while a colour is picked shows it; `change` writes the colour to every target.
 */
export function ringColorChoices(store: StoreApi<ViewAtlasState>, tokenId: string, tintable: boolean, change: (ringColor: string | undefined) => void): () => ContextMenuEntry[] {
  const picker = React.createRef<HTMLInputElement>();
  return () => {
    const current = readRingColor(store.getState().objects.tokens[tokenId]?.ringColor);
    const custom = isCustomRingColor(current);
    return [
      ...ringColors().map((color) => ({
        type: 'item' as const,
        label: color.name,
        ...(!tintable && { disabled: true }),
        checked: color.value === null ? current === undefined : color.value === current,
        onClick: () => change(color.value ?? undefined),
      })),
      {
        type: 'item' as const,
        label: t('token.ringColorCustom'),
        ...(!tintable && { disabled: true }),
        checked: custom,
        // The picker opens over the menu, which shows the colour as it is tried
        keepOpen: true,
        leading: <RingColorWell store={store} color={current ?? CUSTOM_RING_COLOR_START} disabled={!tintable} picker={picker} onChange={(color) => change(readRingColor(color))} />,
        onClick: () => {
          if (picker.current) openColourPicker(picker.current);
        },
      },
    ];
  };
}
