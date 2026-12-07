/*
 * What ATM keeps and where: the user's frames, backdrops and source pictures as files in the vault's
 * `ATM` folder, their names, tags and stars and every token's recipe in the plugin's data, and the
 * finished tokens in Atlas' own folders (`atlasFiles.js`). Files in the vault go through Obsidian's
 * vault, not its adapter: Atlas takes a token in on the vault's `create` and `modify` events.
 */
const atlas = require('./atlasFiles.js');
const library = require('./libraryModel.js');
const { readRecipe } = require('./recipe.js');

const ROOT = 'ATM';
const FOLDERS = { frame: `${ROOT}/frames`, backdrop: `${ROOT}/backdrops`, source: `${ROOT}/sources` };
const LISTS = { frame: 'frames', backdrop: 'backdrops' };
/** The frames ATM brings, in its own `rings` folder. All are greyscale and take a colour. */
const BUILT_IN = [
  { id: 'builtin:band', name: 'Band', file: 'band.webp', opening: 0.84 },
  { id: 'builtin:metallic', name: 'Metallic', file: 'metallic.webp', opening: 0.84 },
  { id: 'builtin:wispy', name: 'Wispy', file: 'wispy.webp', opening: 0.84 },
  { id: 'builtin:smokey', name: 'Smokey', file: 'smokey.webp', opening: 0.89 },
  { id: 'builtin:stone', name: 'Stone', file: 'stone.webp', opening: 0.84 },
];

module.exports = (obsidian) => class Store {
  constructor(plugin) {
    this.plugin = plugin;
    this.app = plugin.app;
    this.frames = [];
    this.backdrops = [];
    this.recipes = {};
    this.lastCollection = '';
    this.listeners = new Set();
  }

  async load() {
    const data = (await this.plugin.loadData()) || {};
    const kept = library.readLibrary(data.frames, 'frame');
    const builtIn = BUILT_IN.filter((frame) => !kept.some((entry) => entry.id === frame.id))
      .map((frame) => library.readEntry({ ...frame, tint: true, builtIn: true, tags: [] }, 'frame'));
    this.frames = [...builtIn, ...kept];
    this.backdrops = library.readLibrary(data.backdrops, 'backdrop');
    this.recipes = {};
    for (const [id, value] of Object.entries(data.recipes || {})) {
      const recipe = readRecipe(value);
      if (recipe) this.recipes[id] = recipe;
    }
    this.lastCollection = typeof data.lastCollection === 'string' ? data.lastCollection : '';
  }

  /** Other keys in the plugin's data (the prototype's cutouts) stay as they are. */
  async save() {
    const data = (await this.plugin.loadData()) || {};
    await this.plugin.saveData({ ...data, frames: this.frames, backdrops: this.backdrops, recipes: this.recipes, lastCollection: this.lastCollection });
    for (const listener of this.listeners) listener();
  }

  onChange(listener) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  list(kind) {
    return this[LISTS[kind]];
  }

  entry(kind, id) {
    return this.list(kind).find((entry) => entry.id === id) || null;
  }

  pathOf(kind, entry) {
    return entry.builtIn ? `${this.plugin.manifest.dir}/rings/${entry.file}` : `${FOLDERS[kind]}/${entry.file}`;
  }

  urlOf(kind, entry) {
    return this.app.vault.adapter.getResourcePath(this.pathOf(kind, entry));
  }

  async bytes(path) {
    return this.app.vault.adapter.readBinary(path);
  }

  async bitmap(path) {
    return createImageBitmap(new Blob([await this.bytes(path)]));
  }

  async ensureFolder(path) {
    let at = '';
    for (const part of path.split('/')) {
      at = at === '' ? part : `${at}/${part}`;
      if (!this.app.vault.getAbstractFileByPath(at) && !(await this.app.vault.adapter.exists(at))) await this.app.vault.createFolder(at);
    }
  }

  /** Writes a file through the vault, over the one that is there. */
  async write(path, data) {
    await this.ensureFolder(path.slice(0, path.lastIndexOf('/')));
    const file = this.app.vault.getAbstractFileByPath(path);
    const text = typeof data === 'string';
    if (file instanceof obsidian.TFile) return text ? this.app.vault.modify(file, data) : this.app.vault.modifyBinary(file, data);
    return text ? this.app.vault.create(path, data) : this.app.vault.createBinary(path, data);
  }

  unique(name, extension) {
    const safe = String(name).replace(/[^a-zA-Z0-9]/g, '_').slice(0, 40) || 'picture';
    return `${safe}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.${extension}`;
  }

  /** Adds a frame or a backdrop: the picture into the vault, its facts into the list. */
  async add(kind, facts, data, extension) {
    const file = this.unique(facts.name, extension);
    await this.write(`${FOLDERS[kind]}/${file}`, data);
    const entry = library.readEntry({ ...facts, id: `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, file }, kind);
    this[LISTS[kind]] = [...this.list(kind), entry];
    await this.save();
    return entry;
  }

  async change(kind, id, changes) {
    this[LISTS[kind]] = library.change(this.list(kind), id, changes).map((entry) => library.readEntry(entry, kind));
    await this.save();
  }

  /** Takes an entry off the list and its picture to the trash. A frame ATM brought only leaves the list until ATM loads again. */
  async remove(kind, id) {
    const entry = this.entry(kind, id);
    if (!entry) return;
    this[LISTS[kind]] = library.without(this.list(kind), id);
    await this.save();
    const file = entry.builtIn ? null : this.app.vault.getAbstractFileByPath(this.pathOf(kind, entry));
    if (file) await this.app.fileManager.trashFile(file);
  }

  /** A copy of the picture a token is made from, so that the token can be made again when the original is gone. */
  async keepSource(name, data, extension) {
    const path = `${FOLDERS.source}/${this.unique(name, extension)}`;
    await this.write(path, data);
    return path;
  }

  /** Atlas' collections: the folders it keeps them in. */
  async collections() {
    const adapter = this.app.vault.adapter;
    if (!(await adapter.exists(atlas.COLLECTIONS_FOLDER))) return [];
    const listed = await adapter.list(atlas.COLLECTIONS_FOLDER);
    return listed.folders.map((folder) => folder.slice(folder.lastIndexOf('/') + 1)).filter((name) => !name.startsWith('.')).sort((a, b) => a.localeCompare(b));
  }

  /** Where a token's record lies now: the user may have moved the token to another collection in Atlas. */
  async recordOf(id, expected) {
    const adapter = this.app.vault.adapter;
    for (const collection of [expected, ...(await this.collections())]) {
      const path = collection ? atlas.recordPath(collection, id) : null;
      if (path && (await adapter.exists(path))) return { path, record: atlas.parse(await adapter.read(path)) };
    }
    return null;
  }

  /**
   * Writes a token into Atlas' library: its picture, then its record, which is what Atlas takes in.
   * A token made before keeps its id and, where the picture's kind is the same, its picture's path, so
   * that the tokens of it already on maps show the new picture. Answers the recipe as kept.
   */
  async saveToken(recipe, data, extension) {
    const now = Date.now();
    const found = recipe.tokenId ? await this.recordOf(recipe.tokenId, recipe.collection) : null;
    const id = recipe.tokenId || atlas.newTokenId(now, Math.random());
    const samePlace = recipe.imagePath && recipe.imagePath.endsWith(`.${extension}`);
    const imagePath = samePlace ? recipe.imagePath : atlas.artPath(recipe.name || 'token', extension, now, Math.random());
    await this.write(imagePath, data);
    const token = { id, name: recipe.name, tags: recipe.tags, collection: recipe.collection, imagePath, size: recipe.size, playerCharacter: recipe.playerCharacter, createdAt: recipe.createdAt };
    const record = found && found.record ? atlas.editedRecord(found.record, token, now) : atlas.tokenRecord(token, now);
    await this.write(found ? found.path : atlas.recordPath(recipe.collection, id), atlas.serialize(record));
    const kept = { ...recipe, tokenId: id, imagePath, collection: record.collection, createdAt: record.createdAt };
    this.recipes = { ...this.recipes, [id]: kept };
    this.lastCollection = record.collection;
    await this.save();
    return kept;
  }

  /** Forgets a token's recipe. The token stays in Atlas; it can no longer be edited here. */
  async forget(id) {
    const { [id]: _gone, ...rest } = this.recipes;
    this.recipes = rest;
    await this.save();
  }
};

module.exports.FOLDERS = FOLDERS;
module.exports.BUILT_IN = BUILT_IN;
