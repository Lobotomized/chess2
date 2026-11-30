# Chess 2 desktop (Steam build)

A native Windows app (Electron) that opens the online Chess 2 game in its own window.
The game server is not bundled. The app connects to `GAME_URL` in `main.js`.

## Build

```powershell
cd desktop
npm install
npm run dist
```

Output: `desktop/dist/win-unpacked/` holds `Chess 2.exe` and its support files (about 270 MB).
**Ship the whole folder**, not just the exe.

Test against a local server:

```powershell
$env:CHESS2_URL = "http://localhost:8080/"; & ".\dist\win-unpacked\Chess 2.exe"
```

Keys: F11 fullscreen, F5 reload, Ctrl+Shift+I devtools.
Links to other sites (Stripe and others) open in the player's normal browser.

## Upload to Steam

1. In Steamworks, create the app and a depot.
2. With SteamCMD / ContentBuilder, set the depot's content root to `desktop/dist/win-unpacked`.
3. In Steamworks > Installation > General, add a launch option: executable `Chess 2.exe`, OS Windows.
4. Upload the build, then set it live on a branch.
