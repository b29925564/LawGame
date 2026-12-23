import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { hiresOf } from '../hires.js';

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
