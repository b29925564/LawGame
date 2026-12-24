const { contextBridge, ipcRenderer } = require('electron');

// 遊戲程式照舊讀寫 localStorage；這裡在頁面腳本執行前把檔案倒進去，之後每次寫入都送回檔案。
const { items, lang } = ipcRenderer.sendSync('save:load');
if (items) {
  localStorage.clear();
  for (const [k, v] of Object.entries(items)) localStorage.setItem(k, v);
}
// 第一次開：系統不是中文就用英文介面。
if (lang && localStorage.getItem('lawgame-lang') === null)
  localStorage.setItem('lawgame-lang', lang);

const snapshot = () => ({ ...localStorage });
const writeNow = () => ipcRenderer.sendSync('save:write-sync', snapshot());
let dirty = false;
let leaving = false;
const flush = () => {
  if (!dirty) return;
  dirty = false;
  ipcRenderer.send('save:write', snapshot());
};
contextBridge.executeInMainWorld({
  func: (changed) => {
    for (const name of ['setItem', 'removeItem', 'clear']) {
      const original = Storage.prototype[name];
      Storage.prototype[name] = function (...args) {
        const result = original.apply(this, args);
        if (this === localStorage) changed();
        return result;
      };
    }
  },
  args: [
    () => {
      if (leaving) return void writeNow();
      if (dirty) return;
      dirty = true;
      setTimeout(flush, 0);
    },
  ],
});
// 關視窗或重新載入：等檔案真的寫完才走。遊戲自己也在 pagehide 自動存檔，排在這個監聽之後，
// 所以從這一刻起每次寫入都當場落地。
addEventListener('pagehide', () => {
  leaving = true;
  writeNow();
});
// 主程式要關視窗：走一遍跟離開頁面一樣的存檔（遊戲聽到 pagehide 就自動存檔），寫完才回覆。
ipcRenderer.on('save:now', () => {
  dispatchEvent(new Event('pagehide'));
  ipcRenderer.send('save:done');
});

contextBridge.exposeInMainWorld('lawgameDesktop', {
  quit: () => ipcRenderer.send('app:quit'),
  isFullscreen: () => ipcRenderer.invoke('window:is-fullscreen'),
  setFullscreen: (on) => ipcRenderer.send('window:set-fullscreen', !!on),
  /** 全螢幕狀態改變時通知（F11 也會）；回傳取消訂閱的函式。 */
  onFullscreen: (f) => {
    const listener = (_e, on) => f(on);
    ipcRenderer.on('window:fullscreen', listener);
    return () => ipcRenderer.off('window:fullscreen', listener);
  },
});
