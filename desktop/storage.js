import fs from 'node:fs';
import path from 'node:path';

/** 網頁端會寫進 localStorage 的鍵：存檔、設定、語言（lawgame-…）與輔助選項（rd.…）。 */
const OURS = /^(lawgame-|rd\.)/;

/** 只留自己的鍵與字串值；檔案可能被手改或被雲端同步弄壞，不能照單全收。 */
export function clean(items) {
  if (!items || typeof items !== 'object' || Array.isArray(items)) return null;
  return Object.fromEntries(
    Object.entries(items).filter(([k, v]) => OURS.test(k) && typeof v === 'string'),
  );
}

function read(file) {
  try {
    return clean(JSON.parse(fs.readFileSync(file, 'utf8')).items);
  } catch {
    return null;
  }
}

/**
 * 遊戲進度的本機檔。網頁版存在 localStorage，桌面版把它整份鏡射到一個 JSON 檔：
 * Steam 雲端同步的是檔案，玩家也備份得到。啟動時以檔案為準。
 */
export class SaveFile {
  constructor(dir) {
    this.file = path.join(dir, 'save.json');
    this.backup = path.join(dir, 'save.backup.json');
    fs.mkdirSync(dir, { recursive: true });
  }

  /** 讀進度；檔案壞了就用上次啟動時的備份，壞檔改名留著。都沒有回傳 null。 */
  load() {
    const items = read(this.file);
    if (items) {
      try {
        fs.copyFileSync(this.file, this.backup);
      } catch {
        // 備份寫不進去不擋開遊戲。
      }
      return items;
    }
    try {
      if (fs.existsSync(this.file))
        fs.renameSync(this.file, this.file.replace(/\.json$/, `.broken-${Date.now()}.json`));
    } catch {
      // 改不了名就讓下一次存檔覆寫。
    }
    return read(this.backup);
  }

  /** 先寫暫存檔再換名：寫到一半斷電，舊的那份還在。 */
  save(raw) {
    const items = clean(raw);
    if (!items) return false;
    const tmp = `${this.file}.tmp`;
    try {
      const fd = fs.openSync(tmp, 'w');
      try {
        fs.writeFileSync(fd, JSON.stringify({ version: 1, items }));
        fs.fsyncSync(fd);
      } finally {
        fs.closeSync(fd);
      }
      fs.renameSync(tmp, this.file);
      return true;
    } catch (e) {
      console.error('存檔寫入失敗', e);
      return false;
    }
  }
}
