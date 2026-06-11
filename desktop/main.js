// Narrato desktop: a thin Chromium shell around the live app.
// Chromium gives us full Web Speech (TTS) support; the app itself updates
// with every web deployment — no desktop release needed for app changes.
const { app, BrowserWindow, shell, session } = require('electron');

const APP_URL = 'https://narrato-tau.vercel.app';

function createWindow() {
  const win = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 420,
    minHeight: 600,
    backgroundColor: '#0b0d13',
    title: 'Narrato',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Allow microphone for the translation tab.
  session.defaultSession.setPermissionRequestHandler((wc, permission, cb) => {
    cb(permission === 'media' || permission === 'speaker-selection');
  });

  // External links (Stripe, key consoles, mailto) open in the OS, not in-app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(APP_URL)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });

  win.loadURL(APP_URL);
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
