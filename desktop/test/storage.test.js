import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { clean, SaveFile } from '../storage.js';
import { resolve, serve } from '../web.js';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'lawgame-'));

test('只收自己的鍵和字串值', () => {
  assert.deepEqual(
    clean({ 'lawgame-ep-auto': 'a', 'rd.a11y.photosafe': '1', x: 'b', 'lawgame-n': 1 }),
    {
      'lawgame-ep-auto': 'a',
      'rd.a11y.photosafe': '1',
    },
  );
  assert.equal(clean([]), null);
  assert.equal(clean(null), null);
});

test('存了讀得回來', () => {
  const d = dir();
  assert.equal(new SaveFile(d).load(), null);
  assert.ok(new SaveFile(d).save({ 'lawgame-ep-auto': '進度' }));
  assert.deepEqual(new SaveFile(d).load(), { 'lawgame-ep-auto': '進度' });
});

test('存檔壞了用上次啟動的備份，壞檔留著', () => {
  const d = dir();
  const s = new SaveFile(d);
  s.save({ 'lawgame-ep-auto': '1' });
  s.load();
  fs.writeFileSync(s.file, '{"version":1,"ite');
  assert.deepEqual(new SaveFile(d).load(), { 'lawgame-ep-auto': '1' });
  assert.ok(fs.readdirSync(d).some((f) => f.includes('broken')));
});

test('網址不能跑出 web/', async () => {
  const root = path.join(path.sep, 'x', 'web');
  assert.equal(resolve(root, 'app://game/'), path.join(root, 'index.html'));
  assert.equal(resolve(root, 'app://game/assets/a.js'), path.join(root, 'assets', 'a.js'));
  assert.equal(resolve(root, 'app://game/..%2f..%2fetc/passwd'), null);
  assert.equal((await serve(root, 'app://game/none.js')).status, 404);
});
