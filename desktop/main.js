// Chess 2 desktop client: a native window around the live game at chesstwo.org.
// Override the server with CHESS2_URL=http://localhost:8080 for local testing.
const { app, BrowserWindow, shell, Menu } = require('electron');

const GAME_URL = process.env.CHESS2_URL || 'https://chesstwo.org/';
const GAME_ORIGIN = new URL(GAME_URL).origin;

function isGameUrl(url) {
  try {
    const u = new URL(url);
    return u.origin === GAME_ORIGIN || u.origin === GAME_ORIGIN.replace('://', '://www.');
  } catch { return false; }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#2d1b15',
    title: 'Chess 2',
    autoHideMenuBar: true,
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  Menu.setApplicationMenu(null);
  win.once('ready-to-show', () => win.show());

  // Links off the game site (Stripe, Discord, etc.) open in the user's browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isGameUrl(url)) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!isGameUrl(url)) { e.preventDefault(); shell.openExternal(url); }
  });

  // F11 fullscreen, F5 reload, Ctrl+Shift+I devtools.
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    else if (input.key === 'F5') { win.webContents.reload(); e.preventDefault(); }
    else if (input.control && input.shift && input.key.toLowerCase() === 'i') { win.webContents.toggleDevTools(); e.preventDefault(); }
  });

  win.webContents.on('did-fail-load', (_e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3 = aborted (normal on redirects)
    const html = `<body style="background:#2d1b15;color:#f0e0c8;font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0">
      <h2>Can't reach the Chess 2 server</h2><p>Check your internet connection.</p>
      <button onclick="location.href='${GAME_URL}'" style="padding:10px 24px;font-size:16px;cursor:pointer">Retry</button></body>`;
    win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  });

  win.loadURL(GAME_URL);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    const [w] = BrowserWindow.getAllWindows();
    if (w) { if (w.isMinimized()) w.restore(); w.focus(); }
  });
  app.whenReady().then(createWindow);
  app.on('window-all-closed', () => app.quit());
}
