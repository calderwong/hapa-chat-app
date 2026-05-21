const { app, BrowserWindow } = require('electron');
const { createServer } = require('./server/server');

let server;

async function createWindow() {
  const port = Number(process.env.HAPA_CHAT_PORT || 3737);
  server = createServer();
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    title: 'Hapa Chat',
    webPreferences: { nodeIntegration: false, contextIsolation: true }
  });
  await win.loadURL(`http://127.0.0.1:${port}/`);
}

app.whenReady().then(createWindow);
app.on('window-all-closed', () => {
  if (server) server.close();
  if (process.platform !== 'darwin') app.quit();
});
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
