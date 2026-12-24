// 開真的桌面版跑一遍：標題、全螢幕、第一集開場、存檔落地、關掉重開接得回來。
// 用法：node test/smoke.js [執行檔]；不給執行檔就用開發用的 electron。
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';

const here = path.join(import.meta.dirname, '..');
const exe = process.argv[2] && path.resolve(process.argv[2]);
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'lawgame-smoke-'));
const save = path.join(data, 'saves', 'save.json');
const items = () => JSON.parse(fs.readFileSync(save, 'utf8')).items;

async function until(what, f, ms = 60_000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    try {
      const v = await f();
      if (v) return v;
    } catch (e) {
      last = e;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`等不到：${what}`, { cause: last });
}

async function open(run) {
  const electron = exe ?? (await import('electron')).default;
  const child = spawn(electron, [
    ...(exe ? [] : [here]),
    `--user-data-dir=${data}`,
    '--remote-debugging-port=0',
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
  ]);
  let log = '';
  child.stderr.on('data', (d) => (log += d));
  const closed = new Promise((r) => child.once('exit', r));
  let browser;
  try {
    const url = await until('除錯連接埠', () => {
      if (child.exitCode !== null) throw new Error('程式自己結束了');
      return /ws:\/\/\S+/.exec(log)?.[0];
    });
    browser = await chromium.connectOverCDP(url);
    const page = await until('遊戲視窗', () =>
      browser
        .contexts()
        .flatMap((c) => c.pages())
        .find((p) => p.url().startsWith('app://game/')),
    );
    const bad = [];
    page.on('pageerror', (e) => bad.push(String(e)));
    page.on('console', (m) => m.type() === 'error' && bad.push(m.text()));
    page.on('response', (r) => r.status() >= 400 && bad.push(`${r.status()} ${r.url()}`));
    page.on('request', (r) => /^(https?|wss?):/.test(r.url()) && bad.push(`連外：${r.url()}`));
    await run(page);
    assert.deepEqual(bad, []);
    // 用遊戲自己的離開，而且離開的當下畫面正忙（慢的電腦還在載圖）：關閉前的存檔一樣要寫完。
    // Chromium 只給卸載半秒左右，超過就直接結束畫面程序，所以忙的時間要比那個長。
    await page
      .evaluate(() => {
        window.lawgameDesktop.quit();
        const end = performance.now() + 2500;
        while (performance.now() < end);
      })
      .catch(() => undefined);
    await Promise.race([
      closed,
      new Promise((_, no) => setTimeout(() => no(new Error('按離開後 20 秒還沒關')), 20_000)),
    ]);
  } catch (e) {
    console.error(log);
    for (const p of browser?.contexts().flatMap((c) => c.pages()) ?? [])
      console.error(
        await p
          .locator('body')
          .innerText({ timeout: 2000 })
          .catch(() => ''),
      );
    throw e;
  } finally {
    await browser?.close().catch(() => undefined);
    if (child.exitCode === null) child.kill('SIGKILL');
  }
}

await open(async (page) => {
  await page.locator('.title-screen').waitFor();
  assert.equal(await page.evaluate(() => typeof window.require), 'undefined');
  // macOS 進全螢幕有動畫，要等一下。
  await until('進全螢幕', () => page.evaluate(() => window.lawgameDesktop.isFullscreen()));
  // 螢幕比 1920×1080 大時等比例放大，版面寬度維持在驗過的範圍。
  assert.ok(await page.evaluate(() => innerWidth <= 1921 || innerHeight <= 1081));
  await page.evaluate(() => window.lawgameDesktop.setFullscreen(false));
  await until('離開全螢幕', () =>
    page.evaluate(async () => !(await window.lawgameDesktop.isFullscreen())),
  );
  // 只有第一集：就算有打完的紀錄，也不會列出第二集。
  await page.evaluate(() =>
    localStorage.setItem(
      'lawgame-settings',
      JSON.stringify({ state: { cleared: { ep1: true } }, version: 1 }),
    ),
  );
  await page.reload();
  await page.getByRole('button', { name: /新遊戲|New game/i }).click();
  // 停在第一個畫面就離開：遊戲關閉時的自動存檔要來得及寫進檔案。
  await page.getByRole('button', { name: /^(繼續|Continue)$/i }).waitFor();
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
});

assert.equal(JSON.parse(items()['lawgame-ep-auto']).progress.episode, 'ep1');

await open(async (page) => {
  assert.equal(await page.evaluate(() => window.lawgameDesktop.isFullscreen()), false);
  await page.getByRole('button', { name: /繼續|Continue/i }).click();
  await page.locator('.title-screen').waitFor({ state: 'detached' });
});

fs.rmSync(data, { recursive: true, force: true });
console.log('桌面版冒煙測試通過');
