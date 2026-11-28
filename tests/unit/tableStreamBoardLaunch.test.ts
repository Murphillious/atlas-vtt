import { describe, expect, it } from 'vitest';
import { adbPlaces, listedDevices, openOnBoard, type ProgramResult } from '../../src/app/tableStream/boardLaunch';

const PORT = 47824;
const HEADER = 'List of devices attached\n';
/** A browser that does not answer for its tabs. */
const noTabs = (): Promise<string | null> => Promise.resolve(null);

/** A computer whose tool lies at `place` and answers each call by what `say` gives for its arguments. */
function computer(place: string | null, say: (args: readonly string[]) => ProgramResult | undefined): { run: (file: string, args: readonly string[]) => Promise<ProgramResult>; ran: string[] } {
  const ran: string[] = [];
  return {
    ran,
    run: (file, args) => {
      if (file !== place) return Promise.resolve({ ok: false, output: '' });
      ran.push(args.join(' '));
      return Promise.resolve(args[0] === 'version' ? { ok: true, output: 'Android Debug Bridge' } : say(args) ?? { ok: true, output: '' });
    },
  };
}

describe('opening the table stream on a board by USB', () => {
  it('forwards the stream\'s port to the one board and opens its browser on the page, in the tab it used before', async () => {
    const mac = computer('/opt/homebrew/bin/adb', (args) => (args[0] === 'devices' ? { ok: true, output: `${HEADER}OLY123\tdevice\n\n` } : undefined));
    expect(await openOnBoard(mac.run, noTabs, PORT, '/Users/gm')).toBe('opened');
    expect(mac.ran).toEqual([
      'version',
      'devices',
      '-s OLY123 reverse tcp:47824 tcp:47824',
      '-s OLY123 forward tcp:0 localabstract:chrome_devtools_remote',
      '-s OLY123 shell am start -a android.intent.action.VIEW -d http://localhost:47824/ -n com.android.chrome/com.google.android.apps.chrome.Main --es com.android.browser.application_id atlas',
    ]);
  });

  it('finds the tool where Android Studio puts it, and says so where it is nowhere', async () => {
    expect(adbPlaces('/Users/gm')).toContain('/Users/gm/Library/Android/sdk/platform-tools/adb');
    const studio = computer('/Users/gm/Library/Android/sdk/platform-tools/adb', (args) => (args[0] === 'devices' ? { ok: true, output: `${HEADER}A\tdevice\n` } : undefined));
    expect(await openOnBoard(studio.run, noTabs, PORT, '/Users/gm')).toBe('opened');
    expect(await openOnBoard(computer(null, () => undefined).run, noTabs, PORT, '/Users/gm')).toBe('no-adb');
  });

  it('opens nothing without a board, with one that has not allowed this computer, or with several', async () => {
    const withDevices = (lines: string): Promise<string> => {
      const mac = computer('adb', (args) => (args[0] === 'devices' ? { ok: true, output: HEADER + lines } : undefined));
      return openOnBoard(mac.run, noTabs, PORT, null).then((result) => `${result}:${mac.ran.length}`);
    };
    // Only the two questions were asked: nothing was forwarded or started
    expect(await withDevices('')).toBe('no-board:2');
    expect(await withDevices('A\toffline\n')).toBe('no-board:2');
    expect(await withDevices('A\tunauthorized\n')).toBe('unauthorized:2');
    expect(await withDevices('A\tdevice\nB\tdevice\n')).toBe('several:2');
    // A phone that is not allowed beside the board that is: the board is the one
    expect(await withDevices('A\tunauthorized\nB\tdevice\n')).toBe('opened:5');
  });

  it('opens the page in the board\'s own browser where it has no Chrome, and says when a step was refused', async () => {
    const noChrome = computer('adb', (args) => {
      if (args[0] === 'devices') return { ok: true, output: `${HEADER}A\tdevice\n` };
      return args.includes('-n') ? { ok: true, output: 'Error type 3\nError: Activity class does not exist.' } : undefined;
    });
    expect(await openOnBoard(noChrome.run, noTabs, PORT, null)).toBe('opened');
    expect(noChrome.ran.at(-1)).toBe('-s A shell am start -a android.intent.action.VIEW -d http://localhost:47824/');
    const refused = computer('adb', (args) => (args[0] === 'devices' ? { ok: true, output: `${HEADER}A\tdevice\n` } : args.includes('reverse') ? { ok: false, output: 'error: closed' } : undefined));
    expect(await openOnBoard(refused.run, noTabs, PORT, null)).toBe('failed');
  });

  it('closes the tabs that already show the page, and no other, before it opens the page again', async () => {
    const mac = computer('adb', (args) => {
      if (args[0] === 'devices') return { ok: true, output: `${HEADER}A\tdevice\n` };
      return args.includes('tcp:0') ? { ok: true, output: '49542\n' } : undefined;
    });
    const asked: string[] = [];
    const tabs = JSON.stringify([
      { type: 'page', id: '33', url: 'http://localhost:47824/' },
      { type: 'page', id: '46', url: 'http://localhost:47824/' },
      { type: 'page', id: '7', url: 'https://example.com/' },
      { type: 'service_worker', id: '9', url: 'http://localhost:47824/' },
      { type: 'page', id: '../close/7', url: 'http://localhost:47824/' },
    ]);
    const read = (url: string): Promise<string | null> => {
      asked.push(url);
      return Promise.resolve(url.endsWith('/json/list') ? tabs : 'Target is closing');
    };
    expect(await openOnBoard(mac.run, read, PORT, null)).toBe('opened');
    expect(asked).toEqual(['http://127.0.0.1:49542/json/list', 'http://127.0.0.1:49542/json/close/33', 'http://127.0.0.1:49542/json/close/46']);
    // The port this computer lent for the question is given back, before the page is opened
    expect(mac.ran.slice(-3)).toEqual([
      '-s A forward tcp:0 localabstract:chrome_devtools_remote',
      '-s A forward --remove tcp:49542',
      '-s A shell am start -a android.intent.action.VIEW -d http://localhost:47824/ -n com.android.chrome/com.google.android.apps.chrome.Main --es com.android.browser.application_id atlas',
    ]);
  });

  it('opens the page all the same where the browser does not answer for its tabs, or answers with something else', async () => {
    const mac = (): ReturnType<typeof computer> => computer('adb', (args) => {
      if (args[0] === 'devices') return { ok: true, output: `${HEADER}A\tdevice\n` };
      return args.includes('tcp:0') ? { ok: true, output: '49542\n' } : undefined;
    });
    const silent = mac();
    expect(await openOnBoard(silent.run, () => Promise.resolve('<html>not a list</html>'), PORT, null)).toBe('opened');
    expect(silent.ran).toContain('-s A forward --remove tcp:49542');
    const refused = computer('adb', (args) => (args[0] === 'devices' ? { ok: true, output: `${HEADER}A\tdevice\n` } : args.includes('tcp:0') ? { ok: false, output: 'error' } : undefined));
    expect(await openOnBoard(refused.run, noTabs, PORT, null)).toBe('opened');
  });

  it('reads the list of devices as the tool prints it', () => {
    expect(listedDevices(`${HEADER}* daemon started successfully\nOLY123\tdevice\r\nemulator-5554   offline\n\n`)).toEqual([
      { serial: 'OLY123', state: 'device' },
      { serial: 'emulator-5554', state: 'offline' },
    ]);
  });
});
