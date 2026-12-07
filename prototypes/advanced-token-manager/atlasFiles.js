/*
 * The files Atlas VTT keeps a library token in, as the released Atlas reads them: art in its shared
 * assets folder and one record file per token in the collection's `tokens` folder. Atlas watches the
 * vault and takes in a record another plugin wrote. This is Atlas' file format, not an API: when the
 * format changes, this file follows.
 *
 * No Obsidian and no DOM here, so that the unit tests can load this file as it is.
 */
const ASSETS_FOLDER = 'atlas-vtt/assets';
const COLLECTIONS_FOLDER = 'atlas-vtt/collections';
const RECORD_KEY = 'atlasRecord';
const RECORD_FORMAT = 1;
/** Characters Atlas refuses in a collection's name, which is its folder's. */
const INVALID_NAME = /[\\/:*?"<>|#^[\]]/;
/** What a studio token's record states itself; every other field of a record Atlas wrote is kept. */
const OWN_FIELDS = ['name', 'tags', 'imagePath', 'showRing', 'size', 'playerCharacter'];

function newTokenId(now, random) {
  return `token-${now}-${random.toString(36).slice(2, 8).padEnd(6, '0')}`;
}

/** A unique path for token art, named as Atlas names what it stores. */
function artPath(name, extension, now, random) {
  const safe = String(name).replace(/[^a-zA-Z0-9]/g, '_') || 'token';
  return `${ASSETS_FOLDER}/${safe}_${now}_${random.toString(36).slice(2, 8).padEnd(6, '0')}.${extension}`;
}

function collectionFolder(collection) {
  return `${COLLECTIONS_FOLDER}/${collection}`;
}

function recordPath(collection, id) {
  return `${collectionFolder(collection)}/tokens/${id}.json`;
}

/** A collection's name as its folder can carry it; null when nothing is left of it. */
function collectionName(value) {
  const name = String(value || '').replace(new RegExp(INVALID_NAME.source, 'g'), ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '');
  return name === '' ? null : name;
}

function tagsOf(value) {
  const tags = [];
  for (const tag of Array.isArray(value) ? value : []) {
    const text = typeof tag === 'string' ? tag.trim() : '';
    if (text !== '' && !tags.includes(text)) tags.push(text);
  }
  return tags;
}

/**
 * The record of a token the studio made: a whole picture without Atlas' ring. `size` is Atlas' size
 * multiplier and is left out at 1, its default; `playerCharacter` is only ever stored as true.
 */
function tokenRecord(token, now) {
  const record = {
    format: RECORD_FORMAT,
    id: token.id,
    type: 'token',
    name: String(token.name || '').trim() || 'Token',
    tags: tagsOf(token.tags),
    collection: token.collection,
    createdAt: typeof token.createdAt === 'number' ? token.createdAt : now,
    modifiedAt: now,
    imagePath: token.imagePath,
    showRing: false,
  };
  if (typeof token.size === 'number' && Number.isFinite(token.size) && token.size > 0 && token.size !== 1) record.size = token.size;
  if (token.playerCharacter === true) record.playerCharacter = true;
  return record;
}

function serialize(record) {
  return JSON.stringify({ [RECORD_KEY]: record }, null, 2);
}

/** The record a file holds; null when it holds none. */
function parse(text) {
  try {
    const parsed = JSON.parse(text);
    const record = parsed && typeof parsed === 'object' ? parsed[RECORD_KEY] : null;
    return record && typeof record === 'object' && !Array.isArray(record) ? record : null;
  } catch {
    return null;
  }
}

/**
 * A token's record after the studio changed the token: what the studio states replaces the old value,
 * what Atlas added since (a statblock link, say) stays. The thumbnail goes, so that Atlas draws a new one.
 */
function editedRecord(existing, token, now) {
  const fresh = tokenRecord({ ...token, createdAt: existing.createdAt }, now);
  const kept = { ...existing };
  for (const field of [...OWN_FIELDS, 'thumbnailPath']) delete kept[field];
  return { ...kept, ...fresh, collection: typeof existing.collection === 'string' && existing.collection !== '' ? existing.collection : fresh.collection };
}

/** Whether Atlas would take a record file's content in as a token: the conditions its reader sets. */
function isTokenRecord(record) {
  return Boolean(record)
    && typeof record.id === 'string' && record.id !== ''
    && record.type === 'token'
    && typeof record.name === 'string'
    && typeof record.collection === 'string' && record.collection !== ''
    && Array.isArray(record.tags) && record.tags.every((tag) => typeof tag === 'string')
    && typeof record.createdAt === 'number'
    && typeof record.modifiedAt === 'number'
    && typeof record.imagePath === 'string';
}

module.exports = { ASSETS_FOLDER, COLLECTIONS_FOLDER, RECORD_KEY, newTokenId, artPath, collectionFolder, recordPath, collectionName, tagsOf, tokenRecord, serialize, parse, editedRecord, isTokenRecord };
