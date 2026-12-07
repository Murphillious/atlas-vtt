/*
 * ATM's side panel, docked in Obsidian's sidebar: the tokens made in the studio, each a click away
 * from being edited, and the frame and backdrop libraries.
 */
const VIEW = 'atm-panel';
const TABS = [['tokens', 'Tokens'], ['frame', 'Frames'], ['backdrop', 'Backdrops']];

module.exports = (obsidian, parts) => {
  const { ItemView, Menu } = obsidian;

  return class Panel extends ItemView {
    constructor(leaf, plugin) {
      super(leaf);
      this.plugin = plugin;
      this.tab = 'tokens';
    }

    getViewType() { return VIEW; }
    getDisplayText() { return 'Advanced Token Manager'; }
    getIcon() { return 'circle-user-round'; }

    async onOpen() {
      this.contentEl.addClass('atm-panel');
      this.off = this.plugin.store.onChange(() => this.draw());
      this.contentEl.addEventListener('dragover', (event) => event.preventDefault());
      this.contentEl.addEventListener('drop', (event) => {
        const file = event.dataTransfer && event.dataTransfer.files[0];
        if (!file) return;
        event.preventDefault();
        this.plugin.openStudio({ file });
      });
      this.draw();
    }

    async onClose() {
      if (this.off) this.off();
    }

    draw() {
      const host = this.contentEl;
      host.empty();
      host.createEl('button', { text: 'New token', cls: 'mod-cta atm-panel__new', attr: { type: 'button' } }).addEventListener('click', () => this.plugin.openStudio());
      const tabs = host.createDiv({ cls: 'atm-panel__tabs', attr: { role: 'tablist' } });
      for (const [id, label] of TABS) {
        const tab = tabs.createEl('button', { text: label, cls: `atm-chip${id === this.tab ? ' is-on' : ''}`, attr: { type: 'button', role: 'tab', 'aria-selected': String(id === this.tab) } });
        tab.addEventListener('click', () => { this.tab = id; this.draw(); });
      }
      const body = host.createDiv({ cls: 'atm-panel__body' });
      if (this.tab === 'tokens') this.drawTokens(body);
      else parts.libraryGrid(this.app, this.plugin.store, body, { kind: this.tab });
    }

    drawTokens(host) {
      const store = this.plugin.store;
      const recipes = Object.values(store.recipes).sort((a, b) => a.name.localeCompare(b.name));
      if (recipes.length === 0) {
        host.createEl('p', { text: 'Tokens you make in the studio are listed here, to edit them later. Drop a picture on this panel to start one.', cls: 'atm-studio__hint' });
        return;
      }
      const list = host.createDiv({ cls: 'atm-panel__tokens' });
      for (const recipe of recipes) {
        const row = list.createEl('button', { cls: 'atm-panel__token', attr: { type: 'button', 'aria-label': `Edit ${recipe.name}` } });
        const stamp = this.plugin.app.vault.getAbstractFileByPath(recipe.imagePath);
        if (/\.(webm|mp4)$/.test(recipe.imagePath)) row.createDiv({ text: '▶', cls: 'atm-panel__moving' });
        else row.createEl('img', { attr: { src: `${this.app.vault.adapter.getResourcePath(recipe.imagePath)}&atm=${stamp && stamp.stat ? stamp.stat.mtime : 0}`, alt: '', loading: 'lazy' } });
        const words = row.createDiv();
        words.createDiv({ text: recipe.name });
        words.createDiv({ text: recipe.collection, cls: 'atm-studio__state' });
        row.addEventListener('click', () => this.plugin.openStudio({ recipe }));
        row.addEventListener('contextmenu', (event) => {
          const menu = new Menu();
          menu.addItem((item) => item.setTitle('Edit in the studio').setIcon('pencil').onClick(() => this.plugin.openStudio({ recipe })));
          menu.addItem((item) => item.setTitle('Forget (the token stays in Atlas)').setIcon('eraser').onClick(() => store.forget(recipe.tokenId)));
          menu.showAtMouseEvent(event);
        });
      }
    }
  };
};

module.exports.VIEW = VIEW;
