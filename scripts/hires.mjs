/**
 * 桌面版用的高解析底圖與立牌（2304×1440）收進 desktop/hires/：
 *
 *     node scripts/hires.mjs <來源資料夾>
 *
 * 來源資料夾的檔名和 src/ui/plates/ 的桌機版一樣，立牌在 standee/，座標在 standees-hires.json；
 * court-cam/ 是證人席機位的寬圖（2880×1620），檔名和 src/ui/court/cam/ 一樣。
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
rmSync(out, { recursive: true, force: true });
mkdirSync(path.join(out, 'standee'), { recursive: true });

const files = {};
for (const dir of ['', 'standee'])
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

const cam = path.join(root, 'src/ui/court/cam');
const camFrom = path.join(from, 'court-cam');
const cams = {};
if (existsSync(camFrom)) {
  mkdirSync(path.join(out, 'court-cam'));
  for (const name of readdirSync(camFrom).sort()) {
    if (!name.endsWith('.webp')) continue;
    copyFileSync(path.join(camFrom, name), path.join(out, 'court-cam', name));
    cams[name] = hash(readFileSync(path.join(cam, name)));
  }
}

const read = (f) => JSON.parse(readFileSync(f, 'utf8')).sets;
const lowSets = read(path.join(low, 'standees.json'));
const sets = {};
for (const [name, set] of Object.entries(read(path.join(from, 'standees-hires.json'))))
  if (lowSets[name] && set.people.every((p) => !p.desktop || files[`standee/${p.desktop.file}`]))
    sets[name] = { from: setHash(lowSets[name]), size: set.size.desktop, people: set.people };
for (const s of Object.values(sets))
  s.people = Object.fromEntries(s.people.map((p) => [p.id, p.desktop]));
writeFileSync(path.join(out, 'from.json'), `${JSON.stringify({ files, sets, cams }, null, 1)}\n`);
console.log(
  `${Object.keys(files).length} 張圖、${Object.keys(sets).length} 組立牌、${Object.keys(cams).length} 張機位圖`,
);
