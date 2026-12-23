/**
 * 桌面版用的高解析底圖與立牌（2304×1440）收進 desktop/hires/：
 *
 *     node scripts/hires.mjs <來源資料夾>
 *
 * 來源資料夾的檔名和 src/ui/plates/ 的桌機版一樣，立牌在 standee/，座標在 standees-hires.json；
 * court-cam/ 是證人席機位的寬圖（2880×1620），檔名和 src/ui/court/cam/ 一樣。
 * closing/ 是結辯四個鏡頭（2880×1620）的底圖 .avif 和人物圖層 -people.webp，檔名和 src/ui/court/closing/ 一樣。
 * 來源只有其中一部分（例如只有 closing/）時，其他部分留著不動。
 * from.json 記下每一張對應的是哪一版的一般解析度檔：之後原圖換了、高解析版還沒跟上，建置就先用原圖（vite.config.ts 的 hires）。
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { hash, setHash } from '../desktop/hires.js';

const from = process.argv[2];
if (!from) throw new Error('用法：node scripts/hires.mjs <來源資料夾>');
const root = path.join(import.meta.dirname, '..');
const low = path.join(root, 'src/ui/plates');
const out = path.join(root, 'desktop/hires');
const index = path.join(out, 'from.json');
let { files = {}, sets = {}, cams = {}, closing = {} } = JSON.parse(readFileSync(index, 'utf8'));

/** 只清這一部分的圖檔，其他部分不碰。 */
const clear = (dir) => {
  mkdirSync(path.join(out, dir), { recursive: true });
  for (const name of readdirSync(path.join(out, dir)))
    if (/\.(jpg|png|webp|avif)$/.test(name)) rmSync(path.join(out, dir, name));
};

if (existsSync(path.join(from, 'standees-hires.json'))) {
  files = {};
  for (const dir of ['', 'standee']) {
    clear(dir);
    for (const name of readdirSync(path.join(from, dir)).sort()) {
      const file = path.posix.join(dir, name);
      if (!/\.(jpg|png)$/.test(name)) continue;
      if (!existsSync(path.join(low, file))) {
        console.warn(`沒有對應的原圖，跳過：${file}`);
        continue;
      }
      copyFileSync(path.join(from, file), path.join(out, file));
      files[file] = hash(readFileSync(path.join(low, file)));
    }
  }
  const read = (f) => JSON.parse(readFileSync(f, 'utf8')).sets;
  const lowSets = read(path.join(low, 'standees.json'));
  sets = {};
  for (const [name, set] of Object.entries(read(path.join(from, 'standees-hires.json'))))
    if (lowSets[name] && set.people.every((p) => !p.desktop || files[`standee/${p.desktop.file}`]))
      sets[name] = { from: setHash(lowSets[name]), size: set.size.desktop, people: set.people };
  for (const s of Object.values(sets))
    s.people = Object.fromEntries(s.people.map((p) => [p.id, p.desktop]));
}

/** 整個資料夾照檔名收：法庭機位、結辯鏡頭。來源沒有這個資料夾就沿用上次的。 */
const take = (dir, lowDir, pick, was) => {
  if (!existsSync(path.join(from, dir))) return was;
  clear(dir);
  const now = {};
  for (const name of readdirSync(path.join(from, dir)).sort()) {
    if (!pick.test(name)) continue;
    copyFileSync(path.join(from, dir, name), path.join(out, dir, name));
    now[name] = hash(readFileSync(path.join(root, lowDir, name)));
  }
  return now;
};
cams = take('court-cam', 'src/ui/court/cam', /\.webp$/, cams);
closing = take('closing', 'src/ui/court/closing', /\.avif$|-people\.webp$/, closing);

writeFileSync(index, `${JSON.stringify({ files, sets, cams, closing }, null, 1)}\n`);
console.log(
  `${Object.keys(files).length} 張圖、${Object.keys(sets).length} 組立牌、${Object.keys(cams).length} 張機位圖、${Object.keys(closing).length} 張結辯圖`,
);
