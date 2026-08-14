const { app, BrowserWindow, ipcMain, Notification } = require('electron');
const path = require('path');

let mainWindow;
let isMini = false;

// Windows 上让系统通知正常显示
if (process.platform === 'win32') {
  app.setAppUserModelId('com.example.pomodoro');
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 420,
    height: 640,
    minWidth: 320,
    minHeight: 480,
    resizable: true,
    title: '番茄钟',
    backgroundColor: '#f6f5f2',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadFile('index.html');
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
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

// —— IPC ——

ipcMain.on('notify', (_e, { title, body }) => {
  if (Notification.isSupported()) {
    new Notification({ title, body }).show();
  }
});

ipcMain.on('set-mini', (_e, flag) => {
  if (!mainWindow) return;
  isMini = !!flag;
  if (isMini) {
    mainWindow.setMinimumSize(280, 150);
    mainWindow.setSize(300, 190);
    mainWindow.setResizable(false);
    mainWindow.setAlwaysOnTop(true, 'floating');
  } else {
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setResizable(true);
    mainWindow.setMinimumSize(320, 480);
    mainWindow.setSize(420, 640);
  }
});

// 关闭时若处于迷你模式，恢复设置，避免下次打开仍是小窗
app.on('before-quit', () => {
  if (mainWindow && isMini) {
    mainWindow.setAlwaysOnTop(false);
    mainWindow.setResizable(true);
    mainWindow.setMinimumSize(320, 480);
  }
});
