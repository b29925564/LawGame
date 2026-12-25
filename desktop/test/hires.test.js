import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { CAM_WIDE, camsOf, closingOf, hiresOf } from '../hires.js';

const root = path.join(import.meta.dirname, '../..');
const hires = path.join(root, 'desktop/hires');

test('換成高解析的立牌：座標和圖一起換，人不多不少', () => {
  const plates = path.join(root, 'src/ui/plates');
  const low = JSON.parse(readFileSync(path.join(plates, 'standees.json'), 'utf8')).sets;
  const { use, standees } = hiresOf(plates, hires);
  assert.ok(use.size > 0);
  for (const [name, set] of Object.entries(standees.sets)) {
    assert.deepEqual(
      set.people.map((p) => p.id),
      low[name].people.map((p) => p.id),
    );
    // 座標還是原圖的像素，站的位置和大小跟原圖差不到幾個像素（透明邊不一樣寬）。
    set.people.forEach((p, i) => {
      const was = low[name].people[i].desktop;
      p.desktop?.box.forEach((n, k) => assert.ok(Math.abs(n - was.box[k]) < 14, `${name} ${p.id}`));
    });
  }
});

test('原圖換過、高解析還沒跟上：那一張和同組的立牌照用原圖', () => {
  const plates = mkdtempSync(path.join(os.tmpdir(), 'plates-'));
  cpSync(path.join(root, 'src/ui/plates'), plates, { recursive: true });
  const { files, sets } = JSON.parse(readFileSync(path.join(hires, 'from.json'), 'utf8'));
  const [name, set] = Object.entries(sets).find(([, s]) => Object.keys(s.people).length > 1);
  const people = Object.values(set.people).map((p) => `standee/${p.file}`);
  const plate = Object.keys(files).find((f) => !f.startsWith('standee/'));
  writeFileSync(path.join(plates, people[0]), 'x');
  writeFileSync(path.join(plates, plate), 'x');
  const { use, standees, stale } = hiresOf(plates, hires);
  for (const f of [plate, ...people]) {
    assert.ok(!use.has(f), f);
    assert.ok(stale.includes(f), f);
  }
  const low = JSON.parse(readFileSync(path.join(plates, 'standees.json'), 'utf8')).sets[name];
  assert.deepEqual(standees.sets[name], low);
});

const cam = path.join(root, 'src/ui/court/cam');

/** webp 的寬（VP8 或 VP8X 檔頭）。 */
function webpWidth(file) {
  const b = readFileSync(file);
  return b.toString('latin1', 12, 16) === 'VP8X'
    ? b.readUIntLE(24, 3) + 1
    : b.readUInt16LE(26) & 0x3fff;
}

test('機位寬圖：一格三張一起換，圖真的有那麼寬', () => {
  const { use, wide } = camsOf(cam, hires);
  assert.ok(use.size > 0);
  const bench = [...use].filter((f) => f.startsWith('bench-'));
  const jury = [...use].filter((f) => f.startsWith('jury-'));
  assert.deepEqual(jury, ['jury-prelim-default.webp']);
  assert.equal(use.size - bench.length - jury.length, Object.keys(wide).length * 3);
  assert.equal(bench.length, bench.filter((f) => /-p\d\.webp$/.test(f)).length * 3);
  for (const f of use) assert.equal(webpWidth(path.join(hires, 'court-cam', f)), CAM_WIDE, f);
});

test('證人席有一張原圖換過：那一格三張都照用原圖，也不報寬圖', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'cam-'));
  cpSync(cam, dir, { recursive: true });
  writeFileSync(path.join(dir, 'witness-prelim-default-rim.webp'), 'x');
  const { use, wide, stale } = camsOf(dir, hires);
  assert.equal(wide.prelim, undefined);
  assert.ok([...use].every((f) => !f.includes('witness-prelim')));
  assert.equal(stale.filter((f) => f.includes('prelim')).length, 3);
});

test('法官席有一張英文底圖換過：那一格三張都照用原圖，其他格不受影響', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'cam-'));
  cpSync(cam, dir, { recursive: true });
  writeFileSync(path.join(dir, 'bench-d1-am-p5-en.webp'), 'x');
  const { use, stale } = camsOf(dir, hires);
  assert.deepEqual(stale, [
    'bench-d1-am-p5-en.webp',
    'bench-d1-am-p5-front.webp',
    'bench-d1-am-p5.webp',
  ]);
  assert.ok(use.has('bench-d1-am-p4.webp'));
});

const closing = path.join(root, 'src/ui/court/closing');

test('結辯鏡頭：底圖和人物圖層一起換，寬度一樣', () => {
  const { use, stale } = closingOf(closing, hires);
  assert.equal(use.size, 8);
  assert.deepEqual(stale, []);
  for (const f of use)
    if (f.endsWith('.webp')) assert.equal(webpWidth(path.join(hires, 'closing', f)), 2880, f);
});

test('結辯的人物圖層換過：那個鏡頭的底圖也照用原圖', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'closing-'));
  cpSync(closing, dir, { recursive: true });
  writeFileSync(path.join(dir, 'closing-c2-people.webp'), 'x');
  const { use, stale } = closingOf(dir, hires);
  assert.ok([...use].every((f) => !f.includes('c2')));
  assert.equal(stale.length, 2);
});
