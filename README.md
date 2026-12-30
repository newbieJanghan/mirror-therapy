<p align="center"><img src=".github/assets/icon.png" width="112" alt="Mirror Therapy icon"></p>

<h1 align="center">Mirror Therapy</h1>

<p align="center">A small Mac menu bar app that shows you a mirror at random moments,<br>so you notice how you are sitting and fix it.</p>

<p align="center">
  <a href="https://github.com/newbieJanghan/mirror-therapy/releases/latest"><b>Download for macOS</b></a> ·
  <a href="README.ko.md">한국어</a>
</p>

<p align="center"><img src=".github/assets/hero.png" width="100%" alt="Screenshot: a round mirror with a dashed head-and-shoulders guide floating over a code editor; the face is covered with a smiley sticker"></p>

- **Shows up unannounced.** Every 15–45 minutes by default, for 5–8 seconds.
- **Has a posture guide.** Line your head and shoulders up with the dashed outline.
- **Stays out of your way.** It doesn't take keyboard focus, so you can keep typing. It also appears over full-screen apps.
- **Keeps the camera off** until the mirror is about to appear.
- **Is free and open source.** No account, no ads.

## Install

Requires macOS 13 (Ventura) or later, on an Intel or Apple Silicon Mac. There is no Windows version yet.

1. Download the `.dmg` from the [latest release](https://github.com/newbieJanghan/mirror-therapy/releases/latest).
2. Open it and drag **Mirror Therapy** into **Applications**.
3. Open the app. macOS blocks it the first time; see below.
4. Allow camera access when asked.

### Why macOS shows a warning

Apple checks ("notarizes") apps from members of its paid developer program. This app isn't notarized yet, so macOS can't confirm who made it and blocks the first launch. You only need to allow it once per download.

**macOS 15 or later**

1. Open the app, then close the warning.
2. Go to **System Settings → Privacy & Security** and scroll down to the message about Mirror Therapy.
3. Click **Open Anyway** and confirm.

**macOS 13 and 14**

Right-click the app in Applications, choose **Open**, then click **Open** again.

<details>
<summary>If that doesn't work: Terminal</summary>

This removes the "downloaded from the internet" mark from this app only, which skips the macOS check for it:

```sh
xattr -dr com.apple.quarantine "/Applications/Mirror Therapy.app"
```

</details>

### Check your download (optional)

You don't have to take the `.dmg` on trust:

- **Is the file intact?** Download `SHA256SUMS.txt` from the same release into the same folder. This command should print `OK`:

  ```sh
  cd ~/Downloads && shasum -a 256 -c SHA256SUMS.txt
  ```

- **Where was it built?** GitHub's servers build releases from this repository. The [build logs](https://github.com/newbieJanghan/mirror-therapy/actions/workflows/release.yml) and the [build script](.github/workflows/release.yml) are public.
- **Prefer your own build?** See [Build from source](#build-from-source).

## Use

The settings window opens when you start the app. Close it and the app keeps running: look for the mirror icon in the menu bar. There is no Dock icon.

| Menu | What it does |
|---|---|
| **Trigger Now** | Shows the mirror right away |
| **Pause / Resume** | Stops or restarts the random popups |
| **Settings…** | Opens the settings |
| **Quit** | Closes the app |

Move the mouse over the mirror or click it to close it early. Drag it to choose a fixed spot; each monitor remembers its own.

<img src=".github/assets/settings-en.png" width="320" alt="Settings: language, popup interval, display duration, mirror shape, display, position, size, posture guide, hover to dismiss">

To start it with your Mac, add it in **System Settings → General → Login Items**. The settings window stays closed when it starts this way.

## Privacy

- The camera turns on just before the mirror appears and turns off when it closes. The Mac's camera light shows you when it is on.
- Video is only shown on your screen. The app never records, saves or sends it, and it doesn't use the microphone.
- The app has no analytics and makes no network requests.
- Settings are stored only on your Mac.

The app runs in Apple's App Sandbox with two permissions, listed in [`Entitlements.plist`](src-tauri/Entitlements.plist):

| Permission | Why |
|---|---|
| Camera | To show the mirror |
| Outgoing network connections | WebKit, the macOS component that draws the app's windows, crashes in the sandbox without it. The app itself doesn't connect to anything. |

## Troubleshooting

<details>
<summary>The mirror doesn't appear, or I denied camera access</summary>

Turn on Mirror Therapy in **System Settings → Privacy & Security → Camera**, then quit and reopen the app. If it isn't in the list, run this and choose **Trigger Now** to be asked again:

```sh
tccutil reset Camera com.mirror.posture
```

</details>

<details>
<summary>I can't find the menu bar icon</summary>

On a MacBook with a notch, icons can be hidden when the menu bar is full. Quit another menu bar app to make room. In version 1.0.1 or later, you can also open the app again from Applications to show its settings.

</details>

<details>
<summary>How do I uninstall it?</summary>

Choose **Quit** from the menu and move the app from Applications to the Trash. macOS keeps your settings in case you reinstall. To remove them too, delete the `com.mirror.posture` folder in `~/Library/Containers` (it may be shown as Mirror Therapy).

</details>

Something else? [Open an issue](https://github.com/newbieJanghan/mirror-therapy/issues/new/choose), in English or Korean.

## Build from source

You need [Node.js](https://nodejs.org) 22, [Rust](https://rustup.rs) and the Xcode Command Line Tools (`xcode-select --install`).

```sh
git clone https://github.com/newbieJanghan/mirror-therapy.git
cd mirror-therapy
npm ci
npm run tauri dev      # run it
npm run tauri build    # build the .app and .dmg into src-tauri/target/release/bundle
```

Built with [Tauri](https://tauri.app), React and TypeScript.

## License

[MIT](LICENSE)
