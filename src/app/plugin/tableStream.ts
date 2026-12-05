import type { Plugin } from 'obsidian';
import { experimentalFeatureOn } from '../experimental/experimentalFeatures';
import { t } from '../i18n';
import { ImageDisplayService } from '../services/ImageDisplayService';
import { PlayerWindowService } from '../services/PlayerWindowService';
import type { SettingsService } from '../services/SettingsService';
import { sha1Base64Of, streamHttpOf } from '../tableStream/nodeModules';
import { boardImage } from '../tableStream/shownImage';
import { TABLE_STREAM_PORT } from '../tableStream/streamProtocol';
import { TableStream } from '../tableStream/TableStream';
import { showNotice } from '../ui/notice';

/**
 * The table stream: while its experimental switch is on, in the desktop app, a touch board's
 * browser can open the players' picture from this computer (`TableStream`). It listens on
 * 127.0.0.1 only, and draws nothing until a page connects.
 */
export function registerTableStream(plugin: Plugin, settings: SettingsService): void {
  let stream: TableStream | null = null;
  const stop = (): void => {
    stream?.stop();
    stream = null;
  };
  const follow = (): void => {
    const wanted = experimentalFeatureOn(plugin.app, 'tableStream');
    if (!wanted) return stop();
    if (stream) return;
    const http = streamHttpOf(window);
    const sha1Base64 = sha1Base64Of(window);
    if (!http || !sha1Base64) return;
    stream = new TableStream({
      http,
      sha1Base64,
      port: TABLE_STREAM_PORT,
      window: () => {
        const service = PlayerWindowService.getInstance();
        return service?.isWindowOpen() ? service : null;
      },
      image: () => ImageDisplayService.getInstance()?.shownImage() ?? null,
      onImageChange: (listener) => ImageDisplayService.onShownImageChange(listener),
      boardImage,
      layout: () => settings.get('tableStreamLayout'),
      now: () => performance.now(),
      setTimer: (run, ms) => window.setTimeout(run, ms),
      clearTimer: (timer) => window.clearTimeout(timer),
      onListenError: (error) => {
        console.error('[Atlas] The table stream could not listen', error);
        showNotice(t('tableStream.portTaken', { port: TABLE_STREAM_PORT }));
        stop();
      },
      onCannotEncode: () => showNotice(t('tableStream.cannotEncode')),
    });
    stream.start();
  };
  plugin.register(settings.onChange(() => {
    follow();
    stream?.layoutChanged();
  }));
  plugin.register(stop);
  follow();
}
