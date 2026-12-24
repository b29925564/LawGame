/**
 * 把自動重跑那一次的操作紀錄（trace.zip）濃縮成一條時間線印在 CI 紀錄裡：每次換頁、每個動作、主控台訊息、錯誤。
 * 附件不一定下載得到（雲端環境的網路規則會擋），印出來才查得到。看「不該有的換頁」就看標「換頁」的行。
 * 用法：node scripts/ci/retry-log.mjs [test-results]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.argv[2] ?? 'test-results';
/** 一個測試最多印幾行（留最後的，錯誤在後面）。 */
const MAX = 80;

const lines = (zip, pattern) => {
  try {
    return execFileSync('unzip', ['-p', zip, pattern], { encoding: 'utf8', maxBuffer: 1 << 29 })
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l));
  } catch {
    return [];
  }
};

for (const dir of existsSync(root) ? readdirSync(root) : []) {
  const zip = join(root, dir, 'trace.zip');
  if (!existsSync(zip)) continue;
  const out = [];
  const trace = lines(zip, '0-trace.trace');
  for (const e of [...trace, ...lines(zip, 'test.trace')]) {
    if (e.type === 'before' && e.class !== 'Test')
      out.push([e.startTime, `${e.class}.${e.method} ${JSON.stringify(e.params).slice(0, 160)}`]);
    else if (e.type === 'after' && e.error)
      out.push([e.endTime, `錯誤 ${e.callId}：${e.error.message}`]);
    else if (e.type === 'console') out.push([e.time, `主控台 ${e.messageType}：${e.text}`]);
    else if (e.type === 'event' && e.method === 'pageError')
      out.push([e.time, `頁面錯誤：${JSON.stringify(e.params).slice(0, 300)}`]);
  }
  for (const { snapshot: s } of lines(zip, '0-trace.network')) {
    const dest = s?.request.headers.find((h) => h.name.toLowerCase() === 'sec-fetch-dest')?.value;
    if (dest === 'document') out.push([s._monotonicTime, `換頁 ${s.request.url}`]);
  }
  out.sort((a, b) => a[0] - b[0]);
  const t0 = out[0]?.[0] ?? 0;
  console.log(`\n=== ${dir}`);
  for (const [t, text] of out.slice(-MAX))
    console.log(`${String(Math.round(t - t0)).padStart(7)} ms  ${text.replace(/\s+/g, ' ')}`);
}
