import type { Translations } from '.';
import type { Translation } from './types';
import { de } from './locales/de';
import { en } from './locales/en';
import { es } from './locales/es';
import { fr } from './locales/fr';
import { it } from './locales/it';
import { pt } from './locales/pt';
import { ru } from './locales/ru';
import { zh } from './locales/zh';

/**
 * The texts of the touch table (the table stream, drawing and moving tokens by touch on the player
 * window): this fork's own, written in English alone. Every other language shows them in English
 * until it has a text of its own.
 */
const TOUCH_TABLE_KEYS: readonly string[] = [
  'experimental.tableStream', 'experimental.tableStreamHint', 'lpv.touchMovesTokens', 'lpv.touchMovesTokensHint',
  'palette.tableDrawing', 'player.tableDrawingOn', 'player.tableDrawingOff', 'player.tableDrawingNeedsTouch',
  'player.pencil', 'player.pencilColour', 'playerBar.tableDrawingOn', 'playerBar.tableDrawingOff',
  'playerBar.tableDrawingNeedsTouch', 'toolbar.tableBoard', 'toolbarEdit.table.label', 'toolbarEdit.table.description',
];
const touchTableTexts: Translation = Object.fromEntries(
  Object.entries(en).filter(([key]) => key.startsWith('tableStream.') || TOUCH_TABLE_KEYS.includes(key)),
);
const withTouchTable = (translation: Translation): Translation => ({ ...touchTableTexts, ...translation });

/**
 * Languages Atlas speaks, keyed by Obsidian's language codes; a new language is registered here. A regional
 * code without its own entry takes its base language (`pt-BR` and `pt` both read `pt`, written in Brazilian Portuguese).
 */
export const TRANSLATIONS: Translations = {
  en,
  de: withTouchTable(de), es: withTouchTable(es), fr: withTouchTable(fr), it: withTouchTable(it),
  pt: withTouchTable(pt), ru: withTouchTable(ru), zh: withTouchTable(zh),
};
