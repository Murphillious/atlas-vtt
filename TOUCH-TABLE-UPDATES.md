# Campaign Vault: version plan for Atlas (touch build) and ATM

How the Campaign Vault's two custom pieces are kept current, and how to get back when an
update goes wrong. Written 2026-12-10, at Atlas 0.23.0 (touch build) and ATM 0.1.1.

## What runs in the vault

| Piece | Where its code lives | How it reaches the vault | Who updates it |
| --- | --- | --- | --- |
| Atlas with touch table | fork `Murphillious/atlas-vtt`, branch `feature/player-window-touch` | built here, three files copied by hand | Claude, when you ask |
| Advanced Token Manager | `honestgoblin/advanced-token-manager`, releases | BRAT, checks at every Obsidian start | BRAT, by itself |
| Maps, tokens, settings | the vault (`atlas-vtt/`, about 930 MB) | Obsidian Sync and File recovery | you |

The two pieces do not depend on each other's code. ATM writes token files in Atlas' own
format and uses nothing only the touch build has.

## The test vault

`~/Atlas QA Sandbox` is a local vault (not in Dropbox) that holds the same two pieces and
nothing else. Every new Atlas touch build and every unreleased ATM change is installed
there first; the Campaign Vault gets a build only after the smoke test passed in the
sandbox. It holds no campaign data, so nothing in it needs a backup, and it may run a
build older or newer than the Campaign Vault's.

- Atlas: the same three files, copied to `.obsidian/plugins/atlas-vtt/`.
- ATM: `npm run build` in `~/advanced-token-manager`, then `main.js`, `manifest.json` and
  `styles.css` copied to `.obsidian/plugins/advanced-token-manager/`. No BRAT here, so a
  change can be tried before it is pushed or released.

## Rules that keep it stable

1. **Never update Atlas from inside Obsidian in this vault.** Settings → Community plugins →
   "Check for updates" offers the official Atlas; accepting it removes touch support.
   Update the other plugins one by one, not with "Update all".
2. **Atlas only moves forward.** Never install a build older than one that has opened your
   maps. Atlas' map format number (`ATLAS_VERSION`, 4 since before 0.22.1) decides this:
   while a new release keeps the same number, going back one release is safe; when it
   rises, going back is not, and that update gets a full copy of `atlas-vtt/` first.
3. **Stable releases only.** The touch branch follows Atlas' numbered releases (0.23.0),
   never the `-beta` ones.
4. **Not on a game day.** Update at least a day before a session, and try the board once.
5. **ATM changes go through a release.** A fix to ATM is a new version number on GitHub;
   BRAT brings it in. Nothing is copied into the vault's ATM folder by hand.

## Updating Atlas (each stable release, or several at once)

You say: "update the touch branch to the latest Atlas". Claude then does, in this order:

1. `git fetch upstream --tags`, pick the newest stable tag.
2. `git merge --no-commit --no-ff <tag>` into `feature/player-window-touch`; resolve the
   files both sides changed, keeping both.
3. Checks, all of which must pass before anything touches the vault:
   typecheck (`npx tsc --noEmit -p .` and the i18n project), all unit tests
   (`npx vitest run --project unit`), lint on the files that differ from the tag,
   `npm run lint:tests`, `npm run check:boundaries`, `npm run build:ci`.
4. Commit the merge locally.
5. Copy the build into `~/Atlas QA Sandbox` and stop there until you have run the smoke
   test in it. The steps below follow on your word.
6. Copy the vault's current `main.js`, `styles.css`, `manifest.json`, `data.json` into
   `.obsidian/atlas-vtt-backup-touch-<old version>/`.
7. Copy `dist/main.js`, `dist/styles.css` and `manifest.json` into
   `.obsidian/plugins/atlas-vtt/`. `data.json` (your settings) is never overwritten.
8. Report what changed, what was checked, and what was not.

You then:

1. In Obsidian: Cmd+P → "Reload app without saving".
2. Check Settings → Atlas → Experimental features → **Table stream** is on.
3. Smoke test (five minutes): open a map, open the player window, "Open on table board
   (USB)", drag a token with a finger, draw with the pencil, roll a die. Then open ATM's
   panel, save one token and place it.
4. Say "push it" once it works; the fork on GitHub is the off-computer copy.

## Updating ATM

A change is built and tried in the sandbox first, then pushed and released. In the
Campaign Vault, BRAT installs the newest release at Obsidian's next start (0.1.2 is published; the vault
still holds 0.1.1 until then). After an Atlas update, the ATM step of the smoke test above
is the check that Atlas still reads ATM's token files.

## Going back

- **Atlas, same map format:** copy the four files from the newest
  `atlas-vtt-backup-touch-*` folder back into `.obsidian/plugins/atlas-vtt/`, reload.
- **Atlas, map format rose:** do not copy an older build in. Ask Claude; the vault's
  `atlas-vtt/` copy from before the update comes back together with the old build.
- **Obsidian replaced Atlas with the official build:** ask Claude to reinstall the touch
  build of the same or a newer version. Your settings survive; the switch may need
  turning on again.
- **ATM:** in BRAT, choose the previous version for the plugin.

## Housekeeping

- Keep the two newest `atlas-vtt-backup-touch-*` folders; older ones can go (16 MB each).
- Each build that goes into the Campaign Vault gets a tag on the merge commit it was built
  from: `touch-<Atlas version>` (first one: `touch-0.23.0`). `git checkout touch-0.23.0`
  followed by `npm ci` and `npm run build:ci` rebuilds that build exactly.
