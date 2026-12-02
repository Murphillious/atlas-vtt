import { ATLAS_VTT_DIR } from '../assetPaths';

/** One JSON file per ring the user added, named after it, with its image beside it; the id inside is the ring's identity. */
export const RING_FOLDER = `${ATLAS_VTT_DIR}/token-rings`;

/** The images in this folder are the backdrops a token can be given; a token names one by its file name. */
export const BACKDROP_FOLDER = `${ATLAS_VTT_DIR}/token-backdrops`;

/** Whether `path` is a file directly in one of the two folders: a ring's record or image, or a backdrop image. */
export function isFramingPath(path: string): boolean {
  return [RING_FOLDER, BACKDROP_FOLDER].some((folder) => path.startsWith(`${folder}/`) && !path.slice(folder.length + 1).includes('/'));
}
