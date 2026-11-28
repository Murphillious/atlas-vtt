/**
 * Opens the table stream's page on a touch board that hangs on this computer by USB: the steps a
 * GM would type into a terminal, done with Android's own tool (`adb`). The board reaches the
 * stream through the cable alone: the stream's port is forwarded to the one device on it, so the
 * map is open to nothing else. This is the only outside program Atlas runs, and only when the GM
 * asks for it: from a fixed list of places, with arguments written here, never through a shell.
 */

/** What a program said, and whether it ended well. */
export interface ProgramResult {
  readonly ok: boolean;
  readonly output: string;
}

/** Runs a program with its arguments, as they are: never a command line a shell reads. */
export type RunProgram = (file: string, args: readonly string[]) => Promise<ProgramResult>;

/**
 * How it went: `opened` with the board's browser on the page; else the step that could not be
 * done. `no-adb`: the tool is not on this computer. `no-board`: no device on the cable.
 * `unauthorized`: the board has not allowed this computer. `several`: more than one device, and
 * none is chosen for the GM. `failed`: a step the tool refused.
 */
export type BoardLaunch = 'opened' | 'no-adb' | 'no-board' | 'unauthorized' | 'several' | 'failed';

/** Where the tool lies: Homebrew's folders, Android Studio's (under `home`), then wherever the system finds it. */
export function adbPlaces(home: string | null): string[] {
  const studio = home === null ? [] : [`${home}/Library/Android/sdk/platform-tools/adb`, `${home}/Android/Sdk/platform-tools/adb`];
  return ['/opt/homebrew/bin/adb', '/usr/local/bin/adb', ...studio, 'adb'];
}

/** The devices `adb devices` lists, each with its state (`device` once the board has allowed this computer). */
export function listedDevices(output: string): { serial: string; state: string }[] {
  const lines = output.split(/\r?\n/);
  // The list follows its heading; before it the tool may say that it started its service
  return lines.slice(lines.findIndex((line) => line.startsWith('List of devices')) + 1).flatMap((line) => {
    const [serial, state] = line.trim().split(/\s+/);
    return serial !== undefined && serial !== '' && state !== undefined && !serial.startsWith('*') ? [{ serial, state }] : [];
  });
}

/** The board's browser, and the name by which it opens the page in the tab it opened it in before. */
const CHROME = 'com.android.chrome/com.google.android.apps.chrome.Main';
const TAB = 'atlas';

/** Opens `http://localhost:<port>/` on the one board on the cable, the port forwarded to this computer's. */
export async function openOnBoard(run: RunProgram, port: number, home: string | null): Promise<BoardLaunch> {
  let adb: string | null = null;
  for (const place of adbPlaces(home)) {
    if ((await run(place, ['version'])).ok) {
      adb = place;
      break;
    }
  }
  if (adb === null) return 'no-adb';
  const listed = await run(adb, ['devices']);
  if (!listed.ok) return 'failed';
  const devices = listedDevices(listed.output);
  const ready = devices.filter((device) => device.state === 'device');
  if (ready.length > 1) return 'several';
  const board = ready[0];
  if (board === undefined) return devices.some((device) => device.state === 'unauthorized') ? 'unauthorized' : 'no-board';
  const on = ['-s', board.serial];
  if (!(await run(adb, [...on, 'reverse', `tcp:${port}`, `tcp:${port}`])).ok) return 'failed';
  const view = ['shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', `http://localhost:${port}/`];
  // `am` ends well even where it could not start anything, and says so
  const started = (result: ProgramResult): boolean => result.ok && !/\bError\b/.test(result.output);
  if (started(await run(adb, [...on, ...view, '-n', CHROME, '--es', 'com.android.browser.application_id', TAB]))) return 'opened';
  // A board without that browser opens the page in the one it has
  return started(await run(adb, [...on, ...view])) ? 'opened' : 'failed';
}
