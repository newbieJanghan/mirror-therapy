# Patched crates

Copies of the crates.io releases with macOS private API use removed (App Store guideline 2.5.1).
`[patch.crates-io]` in `../Cargo.toml` points here. Changes are marked `MIRROR PATCH`; examples and
dev-dependencies are dropped.

| Crate | Version | Removed |
|---|---|---|
| wry | 0.58.2 | private KVC keys `drawsBackground`, `allowsPictureInPictureMediaPlayback`, `fullScreenEnabled`; `developerExtrasEnabled` only in debug builds |
| tao | 0.38.0 | private `NSCursor` selectors (`_windowResize…Cursor`, `_helpCursor`, …) and cursor files read from a system framework |

When Tauri is updated and needs newer versions, Cargo warns that the patch is unused and silently uses
the crates.io copy: vendor the new versions and repeat the patches. `scripts/check-private-api.sh`
(run by `scripts/release.sh`) fails if any of these names is back in the binary.
