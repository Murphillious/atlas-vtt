import { t } from '../i18n';
import { isHexColor } from '../utils/hexColor';

/** Where the colour picker starts for a ring that has no colour yet; not one of the quick picks, so it reads as a custom colour. */
export const CUSTOM_RING_COLOR_START = '#c9a227';

/** The colours a ring that takes one is offered, on a placed token's menu and in the token creator; `null` is the ring's own. */
export function ringColors(): { name: string; value: string | null }[] {
  return [
    { name: t('color.default'), value: null },
    { name: t('color.blue'), value: '#086ddd' },
    { name: t('color.orange'), value: '#ec7500' },
    { name: t('color.red'), value: '#e93147' },
    { name: t('color.yellow'), value: '#e0ac00' },
    { name: t('color.brown'), value: '#a97142' },
    { name: t('color.purple'), value: '#7852ee' },
    { name: t('color.green'), value: '#08b94e' },
    { name: t('color.pink'), value: '#d53984' },
    { name: t('color.cyan'), value: '#00bfbc' },
    { name: t('color.gray'), value: '#ababab' },
    { name: t('color.white'), value: '#ffffff' },
  ];
}

/** The ring colour a token or asset stores (`#rrggbb`), from a value of any kind; undefined for anything else, which is the ring's own. */
export function readRingColor(value: unknown): string | undefined {
  return isHexColor(value) ? value.toLowerCase() : undefined;
}

/** Whether the value is a ring colour that is none of the quick picks: one from the colour picker. */
export function isCustomRingColor(value: unknown): boolean {
  const color = readRingColor(value);
  return color !== undefined && !ringColors().some((quick) => quick.value === color);
}
