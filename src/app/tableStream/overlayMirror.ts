/**
 * What stands over the map for players (their widgets, initiative list and dice rolls), as the stream's page shows it:
 * the very elements Atlas draws, sent as HTML with their images inside, and the stylesheet that
 * dresses them. The page is another browser on another device, so nothing in what it is sent may
 * point back into the vault: an image is its pixels, a colour its value.
 */

/** How an image of the vault is named in the mirrored elements: its path behind this, which only the mirror reads. */
export const VAULT_IMAGE = 'atlas-vault:';
/** An image's address as the mirrored elements name it: a vault path behind `VAULT_IMAGE`, an address any browser can load as it is; null for none. */
export function mirroredImageSrc(imagePath: string): string | null {
  if (imagePath === '') return null;
  return /^(?:https?:|data:)/.test(imagePath) ? imagePath : VAULT_IMAGE + imagePath;
}

/** A portrait is small on the glass: its longer side in pixels as it is sent. */
const IMAGE_SIDE = 256;
/** Changes that come together are sent as one. */
const SETTLE_MS = 50;

export interface OverlayMirrorDeps {
  /** A vault image's bytes; null where there is none. */
  readImage(path: string): Promise<ArrayBuffer | null>;
  /** Makes the copy that is told what the page is to show, where that is not the elements as they are (`showDiceAtRest`). */
  prepare?(host: HTMLElement, copy: HTMLElement): void;
  /** The elements changed: their HTML, whole. */
  changed(html: string): void;
  setTimer(run: () => void, ms: number): number;
  clearTimer(timer: number): void;
}

/** Watches `host` and tells its HTML whenever it changes, every vault image in it as a data URL. */
export class OverlayMirror {
  private readonly observer: MutationObserver;
  private readonly images = new Map<string, Promise<string | null>>();
  private timer: number | undefined;
  private sent: string | null = null;
  private stopped = false;

  constructor(private readonly host: HTMLElement, private readonly deps: OverlayMirrorDeps) {
    const Observer = (host.ownerDocument.defaultView ?? window).MutationObserver;
    this.observer = new Observer(() => this.soon());
    this.observer.observe(host, { subtree: true, childList: true, attributes: true, characterData: true });
    this.soon();
  }

  /** Tells the elements again, changed or not: to a page that has just connected. */
  resend(): void {
    this.sent = null;
    this.soon();
  }

  stop(): void {
    this.stopped = true;
    this.observer.disconnect();
    if (this.timer !== undefined) this.deps.clearTimer(this.timer);
  }

  private soon(): void {
    if (this.timer !== undefined || this.stopped) return;
    this.timer = this.deps.setTimer(() => {
      this.timer = undefined;
      void this.tell();
    }, SETTLE_MS);
  }

  private async tell(): Promise<void> {
    const copy = this.host.cloneNode(true) as HTMLElement;
    this.deps.prepare?.(this.host, copy);
    const pictures = [...copy.querySelectorAll('img')].filter((image) => image.getAttribute('src')?.startsWith(VAULT_IMAGE) === true);
    await Promise.all(pictures.map(async (image) => {
      const url = await this.dataUrl((image.getAttribute('src') ?? '').slice(VAULT_IMAGE.length));
      if (url === null) image.removeAttribute('src');
      else image.setAttribute('src', url);
    }));
    const html = copy.innerHTML;
    if (this.stopped || html === this.sent) return;
    this.sent = html;
    this.deps.changed(html);
  }

  /** A vault image as a data URL, made once per path; null where it cannot be read or drawn. */
  private dataUrl(path: string): Promise<string | null> {
    let made = this.images.get(path);
    if (made === undefined) {
      made = this.encode(path).catch(() => null);
      this.images.set(path, made);
    }
    return made;
  }

  private async encode(path: string): Promise<string | null> {
    const bytes = await this.deps.readImage(path);
    const win = this.host.ownerDocument.defaultView ?? window;
    if (bytes === null) return null;
    const bitmap = await win.createImageBitmap(new Blob([bytes]));
    try {
      const scale = Math.min(1, IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
      const canvas = new win.OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
      const context = canvas.getContext('2d');
      if (context === null) return null;
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.9 });
      return await new Promise<string | null>((resolve) => {
        const reader = new win.FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      });
    } finally {
      bitmap.close();
    }
  }
}

/** What dresses the mirrored elements: Atlas' stylesheet and the values of the theme's variables it reads. */
export interface OverlayStyles {
  readonly css: string;
  /** Declarations of custom properties, each with its value as `doc` computes it. */
  readonly variables: string;
  /** The classes of the document's body, by which the theme tells light from dark. */
  readonly bodyClass: string;
}

/**
 * The masks of `rule` and of the rules inside it, spelled `-webkit-mask`; '' where it has none.
 * This browser writes a mask out as `mask` whichever way the stylesheet spelled it, which a
 * browser before Chromium 120 (a touch board's) does not read: there a token's ring, cut out by a
 * mask, was a filled square over its portrait.
 */
export function prefixedMasks(rule: CSSRule): string {
  const style = (rule as Partial<CSSStyleRule>).style;
  const selector = (rule as Partial<CSSStyleRule>).selectorText;
  if (style !== undefined && selector !== undefined) {
    const whole = style.getPropertyValue('mask');
    // A mask written with a variable has no parts to read: only the whole
    const parts = whole !== ''
      ? [`-webkit-mask: ${whole};`]
      : [...style].filter((name) => name.startsWith('mask-')).map((name) => `-webkit-${name}: ${style.getPropertyValue(name)};`);
    return parts.length === 0 ? '' : `${selector} { ${parts.join(' ')} }`;
  }
  const inner = (rule as Partial<CSSGroupingRule>).cssRules;
  if (inner === undefined) return '';
  const within = [...inner].map(prefixedMasks).filter((text) => text !== '');
  const opening = rule.cssText.indexOf('{');
  return within.length === 0 || opening < 0 ? '' : `${rule.cssText.slice(0, opening)}{ ${within.join(' ')} }`;
}

/**
 * The stylesheet of `doc` that holds Atlas' rules (the one that names `marker`), without its
 * fonts, which are megabytes the page's text does without, and the variables that sheet reads,
 * resolved here: the page has no theme of its own to resolve them by.
 */
export function overlayStyles(doc: Document, marker: string): OverlayStyles {
  const rules: string[] = [];
  for (const sheet of [...doc.styleSheets]) {
    let own: CSSRule[];
    try {
      own = [...sheet.cssRules];
    } catch {
      continue;
    }
    if (!own.some((rule) => rule.cssText.includes(marker))) continue;
    for (const rule of own) {
      if (rule.cssText.startsWith('@font-face')) continue;
      rules.push(rule.cssText);
      const prefixed = prefixedMasks(rule);
      if (prefixed !== '') rules.push(prefixed);
    }
  }
  const css = rules.join('\n');
  const computed = (doc.defaultView ?? window).getComputedStyle(doc.body);
  const names = new Set([...css.matchAll(/var\(\s*(--[\w-]+)/g)].map((match) => match[1] ?? ''));
  const variables = [...names].flatMap((name) => {
    const value = computed.getPropertyValue(name).trim();
    return value === '' ? [] : [`${name}: ${value};`];
  }).join(' ');
  return { css, variables, bodyClass: doc.body.className };
}
