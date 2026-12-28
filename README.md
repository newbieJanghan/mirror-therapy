# Mirror Therapy (거울치료)

A tiny menu-bar / tray app that pops up a webcam "mirror" at random moments so you notice and fix your posture.

- Appears at a random interval (default 15–45 min) for a few seconds, then disappears. The camera is off the rest of the time.
- A dashed head-and-shoulders guide shows where to sit.
- Close it by hovering or clicking. Drag it to remember a spot (per monitor), or let it pick a random spot on the monitor with your mouse.
- Shows over full-screen apps without stealing keyboard focus.

- Video is only shown on screen. It is never recorded, saved or sent anywhere.

Tray menu: **Trigger Now**, **Pause / Resume**, **Settings…**, **Quit**.

## Install (macOS)

Requires macOS 13 (Ventura) or later.

Download the `.dmg` from [Releases](https://github.com/newbieJanghan/mirror-therapy/releases). It is a universal build (Intel + Apple Silicon), ad-hoc signed but not notarized.

1. Open the `.dmg` and drag `Mirror Therapy.app` into `/Applications`.
2. macOS blocks the first launch ("unidentified developer"). On macOS 14 or earlier, right-click the app → **Open** → **Open**. On macOS 15+, try to open it once, then go to System Settings → Privacy & Security → **Open Anyway**. Or run:
   ```sh
   xattr -dr com.apple.quarantine "/Applications/Mirror Therapy.app"
   ```
3. Allow camera access when asked (System Settings → Privacy & Security → Camera).

## Development

```sh
npm install
npm run tauri dev      # run
scripts/release.sh     # universal dmg (src-tauri/target/universal-apple-darwin/release/bundle/dmg/), copied to the release folder
```

Build and distribution options (universal build, signing, GitHub Releases): see [docs/distribution.md](docs/distribution.md).

To change the app icon, replace `src-tauri/icons/source/app-icon.png` (1024×1024) and run:

```sh
npm run tauri icon src-tauri/icons/source/app-icon.png
```

The macOS menu-bar icon is `src-tauri/icons/tray.png` (black on transparent, used as a template image).

## License

[MIT](LICENSE)
