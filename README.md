# GD → .gmd

A static website that turns Geometry Dash levels into `.gmd` files (the format used by GDShare and Geode's level import mods). Everything runs in the browser. There's no backend to host.

## What it does

- **Online level ID**: enter one or more level IDs and get a `.gmd` file for each, or a `.zip` when there are several. Downloads go through GDBrowser by default.
- **My save file**: drop in `CCLocalLevels.dat` to list every level you've made, then download them one at a time or all as a `.zip`. The file never leaves your computer.
- **Level string**: paste a raw or compressed level string to get a `.gmd` file.

## Put it on GitHub Pages

1. Create a new public repo on GitHub, e.g. `gd-gmd`.
2. Upload `index.html`, `style.css`, `app.js`, `worker.js` and `README.md` to the root (**Add file → Upload files**).
3. Go to **Settings → Pages**. Under *Build and deployment*, set Source to **Deploy from a branch**, then pick **main** and **/ (root)**. Save.
4. After a minute the site is live at `https://<your-username>.github.io/gd-gmd/`.

## Optional: your own proxy

The GD servers can't be called straight from a browser. GDBrowser handles that, but if it's down or rate-limiting you, deploy `worker.js` as a free Cloudflare Worker (instructions are in the file). Then paste the worker's URL into **Advanced: use your own proxy** on the site.

## Notes

- macOS `CCLocalLevels.dat` files use AES encryption and aren't supported yet. Windows and Android saves work.
- Respect creators: only reupload or reuse levels with permission.
- Not affiliated with RobTop Games.
