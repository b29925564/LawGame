import { app, BrowserWindow, ipcMain, Menu, protocol, screen, session, shell } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { SaveFile } from './storage.js';
import { serve } from './web.js';

const ORIGIN = 'app://game';
const WEB = path.join(import.meta.dirname, 'web');

// 資料夾名稱固定用專案代號：英文名稱改了，存檔位置和 Steam 雲端路徑也不必跟著動。
app.setPath(
  'userData',
  app.commandLine.getSwitchValue('user-data-dir') || path.join(app.getPath('appData'), 'LawGame'),
);

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

const windowFile = () => path.join(app.getPath('userData'), 'window.json');

/** 上次的視窗：第一次開是全螢幕。存的位置已經不在任何螢幕上（拔掉外接螢幕）就置中。 */
function windowState() {
  let s = {};
  try {
    s = JSON.parse(fs.readFileSync(windowFile(), 'utf8')) ?? {};
  } catch {
    // 第一次開，或檔案壞了。
  }
  const b = s.bounds;
  const ok = b && ['x', 'y', 'width', 'height'].every((k) => Number.isInteger(b[k]));
  const visible =
    ok &&
    screen.getAllDisplays().some(({ workArea: a }) => {
      const w = Math.min(b.x + b.width, a.x + a.width) - Math.max(b.x, a.x);
      const h = Math.min(b.y + b.height, a.y + a.height) - Math.max(b.y, a.y);
      return w > 100 && h > 100;
    });
  return {
    bounds: visible ? b : { width: 1600, height: 900 },
    fullscreen: s.fullscreen !== false,
    maximized: s.maximized === true,
  };
}

/**
 * 介面在 1920×1080 以內逐一驗過（第一級支援範圍）；更大的視窗等比例放大，不讓字在 2K、4K 螢幕上變小。
 * getContentSize 是扣掉系統縮放後的大小，所以 4K 配 200% 縮放不會再放大一次。
 */
const zoomFor = ([w, h]) => Math.max(1, Math.min(w / 1920, h / 1080));

let win = null;

function createWindow() {
  const state = windowState();
  win = new BrowserWindow({
    ...state.bounds,
    minWidth: 1024,
    minHeight: 640,
    fullscreen: state.fullscreen,
    backgroundColor: '#0b0e13',
    show: false,
    webPreferences: {
      preload: path.join(import.meta.dirname, 'preload.cjs'),
      devTools: !app.isPackaged,
      spellcheck: false,
      // 標題畫面一出現就有環境音，不必等玩家先按一下（src/ui/Title.tsx）。
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  if (state.maximized && !state.fullscreen) win.maximize();
  win.once('ready-to-show', () => win.show());

  const tell = () => win.webContents.send('window:fullscreen', win.isFullScreen());
  win.on('enter-full-screen', tell);
  win.on('leave-full-screen', tell);
  // 關閉前先請畫面存檔，收到回覆才真的關。只靠頁面的 pagehide 不夠：Chromium 只給卸載半秒左右，
  // 畫面正忙（慢的電腦還在載圖）就會被直接結束，那一場的進度就丟了。畫面真的卡死，等 10 秒就放行。
  let saved = false;
  const leave = () => {
    if (saved) return;
    saved = true;
    app.quit();
  };
  ipcMain.on('save:done', leave);
  win.on('close', (e) => {
    if (!saved && !win.webContents.isCrashed()) {
      e.preventDefault();
      win.webContents.send('save:now');
      setTimeout(leave, 10_000);
      return;
    }
    const next = {
      bounds: win.getNormalBounds(),
      fullscreen: win.isFullScreen(),
      maximized: win.isMaximized(),
    };
    try {
      fs.writeFileSync(windowFile(), JSON.stringify(next));
    } catch {
      // 記不住視窗大小不影響遊戲。
    }
  });
  win.on('closed', () => (win = null));

  const { webContents } = win;
  const fit = () => webContents.setZoomFactor(zoomFor(win.getContentSize()));
  win.on('resize', fit);
  webContents.on('did-finish-load', fit);
  webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;
    if (input.key === 'F11' || (input.alt && input.key === 'Enter')) {
      e.preventDefault();
      win.setFullScreen(!win.isFullScreen());
    }
  });
  // 製作群的授權連結開在玩家的瀏覽器；遊戲視窗本身不離開遊戲。
  webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url);
    return { action: 'deny' };
  });
  webContents.on('will-navigate', (e) => {
    if (!e.url.startsWith(`${ORIGIN}/`)) e.preventDefault();
  });
  // 畫面程序掛掉就重開一次；進度停在上一次自動存檔。
  let crashed = 0;
  webContents.on('render-process-gone', (_e, { reason }) => {
    if (reason === 'clean-exit' || Date.now() - crashed < 10_000) return;
    crashed = Date.now();
    webContents.reload();
  });
  void win.loadURL(`${ORIGIN}/`);
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.on('window-all-closed', () => app.quit());

  // 不能在最外層 await：Electron 要等主程式這個模組載完才會 ready，會互等。
  void app.whenReady().then(start);
}

function start() {
  // Windows 沒有選單列；macOS 一定要有，不然 Cmd+Q 沒作用。
  Menu.setApplicationMenu(
    process.platform === 'darwin' ? Menu.buildFromTemplate([{ role: 'appMenu' }]) : null,
  );
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, done) => done(false));
  protocol.handle('app', ({ url }) => serve(WEB, url));

  const saves = new SaveFile(path.join(app.getPath('userData'), 'saves'));
  const system = app.getPreferredSystemLanguages()[0] ?? '';
  ipcMain.on('save:load', (e) => {
    e.returnValue = { items: saves.load(), lang: /^zh/i.test(system) ? null : 'en' };
  });
  ipcMain.on('save:write', (_e, items) => saves.save(items));
  ipcMain.on('save:write-sync', (e, items) => {
    e.returnValue = saves.save(items);
  });
  ipcMain.on('app:quit', () => app.quit());
  ipcMain.handle('window:is-fullscreen', () => win?.isFullScreen() ?? false);
  ipcMain.on('window:set-fullscreen', (_e, on) => win?.setFullScreen(on));

  createWindow();
}
