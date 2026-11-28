import { t } from '../i18n';
import { showNotice } from '../ui/notice';
import { openOnBoard, type BoardLaunch } from './boardLaunch';
import { homeFolderOf, runProgramOf } from './nodeModules';
import { TABLE_STREAM_PORT } from './streamProtocol';

/** No step of the tool takes longer than this; one that hangs (a board that went to sleep) ended badly. */
const STEP_TIMEOUT_MS = 15_000;

const SAID: Record<BoardLaunch, () => string> = {
  opened: () => t('tableStream.boardOpened'),
  'no-adb': () => t('tableStream.boardNoAdb'),
  'no-board': () => t('tableStream.boardNone'),
  unauthorized: () => t('tableStream.boardUnauthorized'),
  several: () => t('tableStream.boardSeveral'),
  failed: () => t('tableStream.boardFailed'),
};

let opening = false;

/**
 * The toolbar's button: opens the table stream's page on the board on the USB cable and says how
 * it went. A second press while the first is still at work does nothing.
 */
export async function openTableBoard(win: Window): Promise<void> {
  if (opening) return;
  const run = runProgramOf(win, STEP_TIMEOUT_MS);
  if (run === null) {
    showNotice(t('tableStream.boardDesktopOnly'));
    return;
  }
  opening = true;
  try {
    showNotice(SAID[await openOnBoard(run, TABLE_STREAM_PORT, homeFolderOf(win))]());
  } catch (error) {
    console.error('[Atlas] The table board could not be opened', error);
    showNotice(t('tableStream.boardFailed'));
  } finally {
    opening = false;
  }
}
