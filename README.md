# Frost for Vivaldi

A calm, keyboard-first Vivaldi: floating bar with site icons, Ctrl+K command palette, Ctrl+Tab previews, split view, workspaces, per-site sound mixer, notes, Read later, sleeping tabs, a new start page, windowed fullscreen for videos, and cleaner YouTube, WhatsApp and X. A short welcome tour explains everything on the first start.

Windows only, Vivaldi 8.x. Nothing personal is included: no accounts, passwords, history, sessions or bookmarks.

## Install (easiest): FrostSetup.exe

1. Download **FrostSetup.exe** from the [latest release](https://github.com/Mntrvcss/frost/releases/latest) and run it.
2. Windows may show a blue "Windows protected your PC" (SmartScreen) page because the file is not code-signed. Click **More info**, then **Run anyway**. Some browsers also warn about downloads that are rare and unsigned; the file is small and does the following, nothing else.
3. Press **Install**. If Vivaldi is not installed yet, Frost Setup downloads the official installer from vivaldi.com, checks that it is signed by Vivaldi Technologies, and installs it for your user first.
4. Press **Done**.

Frost Setup is one self-contained program. It never starts PowerShell, a command prompt or any script: it copies the files, edits Vivaldi's window.html (with a one-time backup next to it), updates your shortcuts through the Windows shell API and creates its two scheduled tasks through the Task Scheduler API. The only other program it can ever start is the official Vivaldi installer (when Vivaldi is missing) and itself, to ask Windows for administrator permission for the optional ad blocker.

It installs for your user only. The optional ad blocker (uBlock Origin Lite) is added through a Vivaldi policy, so Windows asks for administrator permission once for that step. If Vivaldi lives in Program Files, right-click FrostSetup.exe and choose Run as administrator, or use the zip below.

Frost appears in Windows **Settings > Apps > Installed apps**. Remove it there (or run `%LOCALAPPDATA%\Frost\Frost.exe --uninstall`): that undoes the window.html change, the shortcut and link-handler changes, both scheduled tasks and the Apps entry. Your Vivaldi settings stay as they are (backups are kept as `*.ocw-backup-*`).

Updates: FrostSetup.exe copies itself to `%LOCALAPPDATA%\Frost\Frost.exe`. A hidden task (**Frost Updater**) runs `Frost.exe --update` at sign-in and once a day. It reads the latest GitHub release, checks the SHA-256 of what it downloads, never closes Vivaldi, and re-applies the look after Vivaldi updates. Anything that fails leaves everything as it was; the log is `%LOCALAPPDATA%\Frost\update.log`. Leftover: after a removal `Frost.exe` itself can remain in `%LOCALAPPDATA%\Frost` (about 0.7 MB) because Windows cannot delete a running program; delete the folder by hand if you like.

## Install from the zip (manual)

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
