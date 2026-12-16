# Frost for Vivaldi

A calm, keyboard-first Vivaldi: floating bar with site icons, Ctrl+K command palette, Ctrl+Tab previews, split view, workspaces, per-site sound mixer, notes, Read later, sleeping tabs, a new start page, windowed fullscreen for videos, and cleaner YouTube, WhatsApp and X. A short welcome tour explains everything on the first start.

Windows only, Vivaldi 8.x. Nothing personal is included: no accounts, passwords, history, sessions or bookmarks.

## Install (one step)

1. Download **frost-kit.zip** from the [latest release](https://github.com/Mntrvcss/frost/releases/latest) and extract the whole zip anywhere.
2. Double-click **Install.cmd** and accept the administrator prompt. Close Vivaldi when it asks.
3. Start Vivaldi from its shortcut.

The installer:

- injects the look into Vivaldi and copies itself to `%APPDATA%\Frost`;
- loads **Frost Helper** from the Vivaldi shortcuts and link handler (no Developer mode needed);
- force-installs **uBlock Origin Lite** through a Vivaldi policy (this is why it needs administrator rights; Vivaldi then shows "Managed by your organization");
- applies keyboard shortcuts, mouse gestures, command chains, theme and look settings, memory saver and secure DNS (Cloudflare). Every changed file is backed up first as `*.ocw-backup-<time>`;
- registers a task that re-applies the look after Vivaldi updates (at sign-in and every hour);
- registers the **auto-updater** (see below).

Switches (run `install.ps1` with PowerShell): `-NoShortcuts`, `-NoLook`, `-NoPerfPrefs`, `-NoUblock`, `-NoAutoReapply`, `-NoUpdater`, `-SkipShortcuts`, `-NoTabSwitchPref`, `-Menus` (also installs the trimmed right-click menus), `-Force` (offer to stop Vivaldi).

## Auto-update

The installer adds a scheduled task called **Frost Updater**. It belongs to your Windows user only and needs no administrator rights. It runs hidden at sign-in and once a day and does this:

1. Asks GitHub (`api.github.com`, no account, no token) for the latest release of `Mntrvcss/frost`.
2. If it is newer than the installed version, downloads `frost-kit.zip` and its `.sha256`, checks that the SHA-256 matches, and only then installs it. If anything fails (offline, wrong hash, broken zip) nothing is changed.
3. An update replaces the look and Frost Helper only. It never asks questions, never touches your Vivaldi settings (those are imported on the first install only) and never closes Vivaldi. New files apply the next time Vivaldi starts. If Vivaldi is using the files at that moment, the update waits for the next run.
4. If Vivaldi itself updated and lost the look, it is re-applied even without a new Frost release.

Files and log: `%LOCALAPPDATA%\Frost` (`update.log`, `version.txt`).

### Stop updates

Double-click **Uninstall-updater.cmd**. It removes the task and `%LOCALAPPDATA%\Frost`; the look stays installed and keeps working, it just stops updating. To update by hand later, download the newest zip and run Install.cmd again.

## Notes

- Frost Helper loads when Vivaldi starts from a shortcut or from a link. If Vivaldi is started some other way, it is missing for that session.
- If Vivaldi lives in Program Files, the update tasks cannot write there: run Install.cmd after Vivaldi updates.

## Uninstall

Double-click **Uninstall.cmd**. It removes the look, the shortcut changes, both tasks, the updater folder and the uBlock policy (`-KeepUblock` keeps it). Settings stay as they are; copy the `*.ocw-backup-*` files back over `Preferences` / `Local State` (Vivaldi closed) to undo them.
