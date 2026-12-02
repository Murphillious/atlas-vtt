import { newPopOut, samePopOut, type PopOut } from '../../../../tokenRings/popOut';
import { pushTokenFraming, type TokenFramingChange } from '../../../../services/tokenRingSync';
import { type App } from 'obsidian';
import type { AssetService } from '../../../../services/AssetService';
import type { AssetThumbnailService } from '../../../../services/AssetThumbnailService';
import { writeAssetImage } from '../../../../services/assetImageFiles';
import { transferAssets } from '../../../../services/assetTransfer/assetTransfer';
import type { ProcessedImage } from '../../../../imageProcessing/imageProcessing';
import { prebuildMosaicCanvasAt } from '../../../../pixi/mosaicCanvas/prebuildMosaicCanvas';
import { cropReset } from './cropMath';
import { prepareSaveImage, type SaveImageContext } from './prepareSaveImages';
import { overwriteStoredImage, storedImageFile } from './storedTokenImage';
import type { EditTokenInput, TokenPreview } from './types';
import { t } from '../../../../i18n';
import { showNotice } from '../../../../ui/notice';

export interface EditedPreviewSave extends SaveImageContext {
  app: App;
  assetService: AssetService;
  thumbnails: AssetThumbnailService;
  editToken: EditTokenInput;
  preview: TokenPreview;
  tags: string[];
  collectionId: string;
}

/** The pop-out a preview's token is saved with: only a framed token has one. */
export function savedPopOut(preview: Pick<TokenPreview, 'showRing' | 'popOut' | 'popOutReach'>): PopOut | undefined {
  return preview.popOut && preview.showRing !== false ? newPopOut(preview.popOutReach) : undefined;
}

/** The backdrop a preview's token is saved with: only a framed token has one. */
export function savedBackdrop(preview: Pick<TokenPreview, 'showRing' | 'backdrop'>): string | undefined {
  return preview.showRing !== false ? preview.backdrop : undefined;
}

/** `popOut` and `backdrop` for a new asset, each left out where the token has none. */
export function popOutField(preview: Pick<TokenPreview, 'showRing' | 'popOut' | 'popOutReach' | 'backdrop'>): { popOut?: PopOut; backdrop?: string } {
  const popOut = savedPopOut(preview);
  const backdrop = savedBackdrop(preview);
  return { ...(popOut && { popOut }), ...(backdrop !== undefined && { backdrop }) };
}

/**
 * What the edit changed of the token's framing, which the tokens placed from it take over; null
 * when nothing. Only what changed: a placed token keeps the ring or backdrop its own menu gave it.
 */
export function changedFraming(editToken: EditTokenInput, preview: TokenPreview): TokenFramingChange | null {
  const framing: TokenFramingChange = {};
  const wasFramed = editToken.showRing !== false;
  if ((preview.showRing !== false) !== wasFramed) framing.showRing = preview.showRing !== false;
  if (preview.ringStyleId !== editToken.ringStyleId) framing.ringStyleId = preview.ringStyleId;
  const popOut = savedPopOut(preview);
  if (!samePopOut(popOut, editToken.popOut && wasFramed ? newPopOut(editToken.popOutReach) : undefined)) framing.popOut = popOut;
  const backdrop = savedBackdrop(preview);
  if (backdrop !== (wasFramed ? editToken.backdrop : undefined)) framing.backdrop = backdrop;
  return Object.keys(framing).length > 0 ? framing : null;
}

/**
 * An edit without an upload crops the stored image when zoom or position changed,
 * or the ring was just turned on (the stored image is then the whole artwork).
 */
function cropsStoredImage(preview: TokenPreview, editToken: EditTokenInput): boolean {
  if (preview.file) return false;
  const { imageScale, imagePosition } = preview;
  const initial = cropReset(preview);
  if (Boolean(preview.popOut) !== Boolean(editToken.popOut)) return true;
  return (preview.showRing !== false && editToken.showRing === false) || imageScale !== initial.imageScale || imagePosition.x !== 0 || imagePosition.y !== 0;
}

/**
 * Updates the edited asset from its single preview, writing a new image only when one was
 * uploaded or the crop changed. Returns the number of assets saved (0 or 1).
 */
export async function saveEditedPreview(save: EditedPreviewSave): Promise<number> {
  const { app, assetService, thumbnails, editToken, preview, tags, collectionId, mode } = save;
  let imagePath = editToken.imagePath ?? editToken.imageUrl;
  let thumbnailPath: string | undefined;
  const source = preview.file ?? (cropsStoredImage(preview, editToken) ? await storedImageFile(app, editToken) : null);
  if (source) {
    let prepared: ProcessedImage;
    try {
      prepared = await prepareSaveImage(source, preview, save);
    } catch (error) {
      console.error(`[TokenCreator] Failed to optimize ${preview.name}:`, error);
      showNotice(t(`creator.${mode}.optimizeFailed`, { name: preview.name }));
      return 0;
    }
    const data = await prepared.image.arrayBuffer();
    imagePath = await overwriteStoredImage(app, editToken.imagePath, data) ?? await writeAssetImage(app, preview.name, data);
    thumbnailPath = await thumbnails.tryThumbnailForImage(imagePath, prepared.thumbnail);
    if (mode === 'map') prebuildMosaicCanvasAt(app, imagePath);
  }
  const before = await assetService.getAssetById(editToken.id);
  const previousThumbnail = before?.type === 'token' || before?.type === 'map' ? before.thumbnailPath : undefined;
  await assetService.updateAsset(editToken.id, {
    name: preview.name, imagePath, showRing: preview.showRing !== false, ringStyleId: preview.ringStyleId, popOut: savedPopOut(preview), backdrop: savedBackdrop(preview), size: preview.size, tags: preview.tags ?? tags,
    ...(source && { thumbnailPath }),
  });
  // Tokens still drawn with an image this edit left behind keep the framing that image was made for
  const framing = mode === 'token' ? changedFraming(editToken, preview) : null;
  if (framing) await pushTokenFraming(app, imagePath, framing);
  // A new image path (an upload, or stored art renamed to .webp) gets a thumbnail of its own
  if (source && previousThumbnail && previousThumbnail !== thumbnailPath) await thumbnails.tryDiscard(previousThumbnail);
  const stored = await assetService.getAssetById(editToken.id);
  if (stored && stored.collection !== collectionId) {
    await transferAssets(app, assetService, { assetIds: [editToken.id], targetCollectionId: collectionId, mode: 'move' });
  }
  return 1;
}
