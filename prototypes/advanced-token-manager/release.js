/*
 * ATM as Obsidian installs it: this file is what `build.mjs` bundles into the one `main.js` of a
 * release, with every other file and the frames ATM brings inside it. It is the token studio alone;
 * `main.js` beside it is the earlier prototype that drew through an Atlas API no release of Atlas has.
 */
const obsidian = require('obsidian');
const shapes = require('./cutoutShape.js');
const makeEditor = require('./cutoutEditor.js');
const install = require('./studioPlugin.js');

const PICTURES = {
  'band.webp': require('./rings/band.webp'),
  'metallic.webp': require('./rings/metallic.webp'),
  'wispy.webp': require('./rings/wispy.webp'),
  'smokey.webp': require('./rings/smokey.webp'),
  'stone.webp': require('./rings/stone.webp'),
};

module.exports = class AdvancedTokenManager extends obsidian.Plugin {
  async onload() {
    this.builtInPictures = PICTURES;
    try {
      await install(this, obsidian, makeEditor(obsidian, shapes));
    } catch (error) {
      console.error('[ATM] Could not start', error);
      new obsidian.Notice('Advanced Token Manager could not start, see the console.');
    }
  }
};
