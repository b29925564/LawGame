// 桌面版的高解析底圖（hires/，由 scripts/hires.mjs 收進來）：建置時換掉 src/ui/plates/ 的桌機版，遊戲程式不用知道。
// 證人席機位（hires/court-cam/ → src/ui/court/cam/）另外把寬度寫進 witness.json 的 wide：能收多緊看底圖有多寬。
// 原圖或立牌改過、高解析版還沒重出的，照用原圖，建置時印出來。網頁版不收這些檔。
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const hash = (data) => createHash('sha256').update(data).digest('hex').slice(0, 16);
export const setHash = (set) => hash(JSON.stringify(set));

/** 證人席寬圖的寬（px）；1920 版的座標都是比例，不用換。 */
export const CAM_WIDE = 2880;

/**
 * 證人席機位：底圖、前景、輪廓光三張要一起換，有一張過期就整格照用原圖。
 * 法官席機位：中英文底圖和前景一起換；輪廓光是柔的受光圖，1920 就夠。
 */
export function camsOf(cam, hires) {
  const { cams = {} } = JSON.parse(readFileSync(path.join(hires, 'from.json'), 'utf8'));
  const fresh = (f) => {
    const p = path.join(cam, f);
    return existsSync(p) && hash(readFileSync(p)) === cams[f];
  };
  const use = new Set();
  const wide = {};
  for (const plate of Object.keys(cams)) {
    const slot = /^witness-(.+)-default\.webp$/.exec(plate)?.[1];
    if (!slot) continue;
    const set = ['', '-front', '-rim'].map((x) => `witness-${slot}-default${x}.webp`);
    if (!set.every(fresh)) continue;
    set.forEach((f) => use.add(f));
    wide[slot] = CAM_WIDE;
  }
  for (const plate of Object.keys(cams).filter((f) => /^bench-.+-p\d\.webp$/.test(f))) {
    const set = ['', '-en', '-front'].map((x) => plate.replace('.webp', `${x}.webp`));
    if (set.every(fresh)) set.forEach((f) => use.add(f));
  }
  // 陪審席機位：只有空椅子那一張（撤回起訴），沒有前景要一起換。
  for (const plate of Object.keys(cams).filter((f) => /^jury-.+-default\.webp$/.test(f)))
    if (fresh(plate)) use.add(plate);
  return { use, wide, stale: Object.keys(cams).filter((f) => !use.has(f)) };
}

/** 結辯鏡頭（2880×1620）：底圖和人物圖層要一起換（中英文底圖共用一張人物），有一張過期就整個鏡頭照用原圖。 */
export function closingOf(low, hires) {
  const { closing = {} } = JSON.parse(readFileSync(path.join(hires, 'from.json'), 'utf8'));
  const fresh = (f) => {
    const p = path.join(low, f);
    return existsSync(p) && hash(readFileSync(p)) === closing[f];
  };
  const use = new Set();
  for (const plate of Object.keys(closing).filter((f) => f.endsWith('.avif'))) {
    const set = [plate, plate.replace(/(-en)?\.avif$/, '-people.webp')];
    if (set.every(fresh)) set.forEach((f) => use.add(f));
  }
  return { use, stale: Object.keys(closing).filter((f) => !use.has(f)) };
}

/** 哪些檔換成高解析（相對於 plates/）、換好的立牌座標、過期沒換的。 */
export function hiresOf(plates, hires) {
  const { files, sets } = JSON.parse(readFileSync(path.join(hires, 'from.json'), 'utf8'));
  const fresh = (f) => {
    const p = path.join(plates, f);
    return existsSync(p) && hash(readFileSync(p)) === files[f];
  };
  const use = new Set(Object.keys(files).filter((f) => !f.startsWith('standee/') && fresh(f)));
  const standees = JSON.parse(readFileSync(path.join(plates, 'standees.json'), 'utf8'));
  for (const [name, set] of Object.entries(standees.sets)) {
    const hi = sets[name];
    const own = set.people.filter((p) => p.desktop).map((p) => `standee/${p.desktop.file}`);
    // 座標和圖要一起換：一組裡有一個人過期，整組照用原圖。
    if (!hi || hi.from !== setHash(set) || !own.every(fresh)) continue;
    own.forEach((f) => use.add(f));
    // 遊戲照原圖的像素算百分比（scenePlate.tsx），高解析的座標換算回去。
    const k = set.size.desktop[0] / hi.size[0];
    for (const p of set.people) {
      if (!p.desktop) continue;
      const at = hi.people[p.id];
      p.desktop = { ...at };
      for (const key of ['box', 'ink', 'head', 'feet', 'crown'])
        if (at[key]) p.desktop[key] = at[key].map((n) => n * k);
    }
  }
  return { use, standees, stale: Object.keys(files).filter((f) => !use.has(f)) };
}

/** Vite 外掛：匯入 plates/、court/cam/、court/closing/ 裡的圖時，有高解析版就改指過去。 */
export function hires(root) {
  const plates = path.join(root, 'src/ui/plates');
  const dir = path.join(root, 'desktop/hires');
  const { use, standees, stale } = hiresOf(plates, dir);
  const cam = path.join(root, 'src/ui/court/cam');
  const cams = camsOf(cam, dir);
  const closing = path.join(root, 'src/ui/court/closing');
  const closings = closingOf(closing, dir);
  stale.push(...cams.stale, ...closings.stale);
  if (stale.length) console.warn(`高解析圖過期，照用原圖：${stale.join('、')}`);
  return {
    name: 'lawgame-hires',
    enforce: 'pre',
    resolveId(source, importer) {
      const [file, query] = source.split('?');
      if (!importer || !/\.(jpg|png|webp|avif)$/.test(file)) return;
      const abs = file.startsWith('/src/')
        ? path.join(root, file)
        : path.resolve(path.dirname(importer), file);
      const rel = path.relative(plates, abs).split(path.sep).join('/');
      const to = use.has(rel)
        ? path.join(dir, rel)
        : path.dirname(abs) === cam && cams.use.has(path.basename(abs))
          ? path.join(dir, 'court-cam', path.basename(abs))
          : path.dirname(abs) === closing && closings.use.has(path.basename(abs))
            ? path.join(dir, 'closing', path.basename(abs))
            : undefined;
      if (to) return to + (query ? `?${query}` : '');
    },
    load(id) {
      if (id.split('?')[0] === path.join(plates, 'standees.json')) return JSON.stringify(standees);
      const witness = path.join(cam, 'witness.json');
      if (id.split('?')[0] === witness)
        return JSON.stringify({ ...JSON.parse(readFileSync(witness, 'utf8')), wide: cams.wide });
    },
  };
}
