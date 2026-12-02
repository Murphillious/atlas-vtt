import { t } from '../i18n';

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
