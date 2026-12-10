import type { Translations } from '.';
import type { Translation } from './types';
import { en } from './locales/en';

// Non-English locales are loaded via Vite's eager glob so root `tsconfig.json` excludes their
// 924 files while Vite bundles and packs every language identically (`tsconfig.i18n.json` checks them).
const OTHER_LOCALES = import.meta.glob<Record<string, Translation>>(
  ['./locales/*/index.ts', '!./locales/en/index.ts'],
  { eager: true },
);

/**
 * The texts of the touch table (the table stream, drawing and moving tokens by touch on the player
 * window): this fork's own, written in English alone. Every other language shows them in English
 * until it has a text of its own.
 */
const TOUCH_TABLE_KEYS: readonly string[] = [
  'lpv.touchMovesTokens', 'lpv.touchMovesTokensHint',
  'palette.tableDrawing', 'player.tableDrawingOn', 'player.tableDrawingOff', 'player.tableDrawingNeedsTouch',
  'player.pencil', 'player.pencilColour', 'playerBar.tableDrawingOn', 'playerBar.tableDrawingOff',
  'playerBar.tableDrawingNeedsTouch', 'toolbar.tableBoard', 'toolbarEdit.table.label', 'toolbarEdit.table.description',
];
const touchTableTexts: Translation = Object.fromEntries(
  Object.entries(en).filter(([key]) => key.startsWith('tableStream.') || TOUCH_TABLE_KEYS.includes(key)),
);
const withTouchTable = (translation: Translation): Translation => ({ ...touchTableTexts, ...translation });

function collectTranslations(): Translations {
  const entries: [string, Translation][] = [['en', en]];
  for (const [modulePath, exported] of Object.entries(OTHER_LOCALES)) {
    const code = /^\.\/locales\/([^/]+)\/index\.ts$/.exec(modulePath)?.[1];
    const table = code ? exported[code] : undefined;
    if (!code || !table) throw new Error(`Locale module ${modulePath} must export a table named "${code ?? ''}"`);
    entries.push([code, withTouchTable(table)]);
  }
  entries.sort(([left], [right]) => left.localeCompare(right));
  return Object.fromEntries(entries);
}

/**
 * Languages Atlas speaks, keyed by Obsidian's language codes; a new language is registered here. A regional
 * code without its own entry takes its base language (`pt-BR` and `pt` both read `pt`, written in Brazilian Portuguese).
 */
export const TRANSLATIONS: Translations = collectTranslations();
