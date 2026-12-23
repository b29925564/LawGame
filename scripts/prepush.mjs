/**
 * 推送前自動檢查：把 GitHub 上會擋下來的東西先在本機跑過，沒過就推不出去。
 *
 * - 自動生效：npm ci／npm install 會跑 prepare（--install），把 git 的 hook 目錄指到 .githooks。
 * - 檢查的是「要推的那個 commit」，不是工作目錄：開一個暫時的 worktree，用完刪掉。
 * - 第一段（全部同時跑）：格式、lint、型別、單元測試（含字型子集和劇本驗證）、建置、檔名大小寫相撞。
 * - 第二段：主程式大小上限（幾秒），再跑依改到的檔案挑出來的瀏覽器測試（PR 快速層）。挑不到的由 GitHub 上那一輪補跑。
 * - 同樣的內容過了一次就記住，再推一次不重跑。
 *
 * 平常不用自己叫它。想在推之前先跑：npm run check:push（檢查 HEAD）；加 --list 跑完第一段後只列出會挑的瀏覽器測試。
 */
import { execFileSync, spawn } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { availableParallelism, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/** 瀏覽器測試的總量上限：CI 上的「工人秒」（四個工人大約除以四）。規則 1 掃描另計。 */
const BUDGET = 400;
/** 全站版面掃描：改到畫面就跑，因為壞的地方常常不在改的那個檔案裡。 */
const SCAN = 'rule1.spec.ts';
/** 主程式大小上限：只讀建好的檔案，每次都跑。 */
const SIZE = 'bundle-size.spec.ts';
/** 有關但沒改到的測試檔，每支抽幾個測試。 */
const SAMPLE = 4;

const git = (...a) =>
  execFileSync('git', a, {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
const tryGit = (...a) => {
  try {
    return git(...a);
  } catch {
    return '';
  }
};
const has = (flag) => process.argv.includes(flag);

if (has('--install')) {
  // 不是 git 的資料夾（例如下載的壓縮檔）或 CI 上不裝。已經自己設過別的 hook 目錄就不蓋掉。
  const now = tryGit('config', '--local', 'core.hooksPath');
  if (!process.env.CI && tryGit('rev-parse', '--git-dir') && (!now || now === '.githooks'))
    tryGit('config', '--local', 'core.hooksPath', '.githooks');
  process.exit(0);
}

const root = git('rev-parse', '--show-toplevel');
process.chdir(root);

/** 要檢查的 commit：hook 從標準輸入拿到要推的分支；手動跑就是 HEAD。 */
function targets() {
  if (!has('--hook')) return [git('rev-parse', 'HEAD')];
  const lines = readFileSync(0, 'utf8').trim().split('\n').filter(Boolean);
  const shas = lines
    .map((l) => l.split(' '))
    .filter(([ref, sha]) => !/^0+$/.test(sha) && !ref.startsWith('refs/tags/'))
    .map(([, sha]) => sha);
  // 已經在 main 上的不用再查（例如把分支移到最新的 main）。
  return [...new Set(shas)].filter((s) => tryGit('merge-base', s, 'origin/main') !== s);
}

/** 找得到的瀏覽器：Playwright 自己裝的，或雲端環境預先裝好的。 */
async function chromium() {
  const { chromium: c } = await import('@playwright/test');
  return [process.env.PW_CHROMIUM, c.executablePath(), '/opt/pw-browsers/chromium'].find(
    (p) => p && existsSync(p),
  );
}

const freePort = () =>
  new Promise((ok) => {
    const s = createServer().listen(0, () => {
      const { port } = s.address();
      s.close(() => ok(port));
    });
  });

/** 跑一個指令；輸出先收著，沒過才印。 */
function run(name, cmd, args, { cwd, env } = {}) {
  const t0 = Date.now();
  return new Promise((ok) => {
    const p = spawn(cmd, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    p.on('error', (e) => ok({ name, pass: false, out: String(e), s: 0 }));
    p.on('close', (code) => {
      const s = Math.round((Date.now() - t0) / 1000);
      console.log(`  ${code === 0 ? '✓' : '✗'} ${name}（${s} 秒）`);
      ok({ name, pass: code === 0, out, s });
    });
  });
}

/** 一段程式裡會出現在測試的字眼：class 名稱和畫面上的中文。註解不算。 */
function words(text) {
  const code = text
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .split('\n')
    .filter((l) => !/^\s*(\/\/|\/?\*)/.test(l))
    .join('\n');
  return new Set([
    ...[...code.matchAll(/[a-z][a-z0-9]*(?:-[a-z0-9]+)+/g)].map((m) => m[0]),
    ...[...code.matchAll(/\.([a-z][a-z0-9]{3,})(?=[\s{,:.>)'"[])/g)].map((m) => m[1]),
    ...[...code.matchAll(/[\u4e00-\u9fff]{2,}/g)].map((m) => m[0]),
  ]);
}

/**
 * 挑瀏覽器測試：改到的測試一定排最前面；其他的看它的內容提到幾個「這次改到的字眼」，
 * 越少測試提到的字眼分數越高（到處都有的 class 幫不上忙）。改到的行算滿分，同檔案其他行算兩成。
 */
function pick(sha, base, files) {
  const show = (p) => tryGit('show', `${sha}:${p}`);
  const specs = git('ls-tree', '--name-only', sha, 'e2e/')
    .split('\n')
    .filter((p) => p.endsWith('.spec.ts') && p !== 'e2e/webkit-smoke.spec.ts')
    .map((p) => p.slice(4));
  const text = new Map(specs.map((s) => [s, show(`e2e/${s}`)]));
  const has = new Map(specs.map((s) => [s, words(text.get(s))]));
  const score = new Map(specs.map((s) => [s, 0]));
  const add = (hit, n) => hit.forEach((s) => score.set(s, score.get(s) + n / hit.length));

  const src = files.filter((f) => /^src\/.*\.(tsx?|css)$/.test(f) && !/\.test\.tsx?$/.test(f));
  const hot = new Set();
  const warm = new Set();
  const names = new Set();
  for (const f of src) {
    const lines = tryGit('diff', '-U0', base, sha, '--', f)
      .split('\n')
      .filter((l) => /^[+-](?![+-]{2})/.test(l))
      .map((l) => l.slice(1));
    for (const w of words(lines.join('\n'))) hot.add(w);
    for (const w of words(show(f))) warm.add(w);
    // 檔名：CourtCamera.tsx 對到 court-cam.spec.ts。
    for (const w of f.slice(4).split(/[/.-]|(?<=[a-z])(?=[A-Z])/)) names.add(w.toLowerCase());
  }
  for (const w of new Set([...hot, ...warm]))
    add(
      specs.filter((s) => has.get(s).has(w)),
      hot.has(w) ? 1 : 0.2,
    );
  const parts = new Set(specs.flatMap((s) => s.replace('.spec.ts', '').split('-')));
  for (const p of parts)
    if (
      p.length > 2 &&
      [...names].some((n) => n.length > 2 && (n.startsWith(p) || p.startsWith(n)))
    )
      add(
        specs.filter((s) => s.replace('.spec.ts', '').split('-').includes(p)),
        3,
      );
  // 改到共用的測試工具或存檔：用到它的測試也算有關。
  for (const f of files.filter((x) => x.startsWith('e2e/') && !x.endsWith('.spec.ts'))) {
    const name = f.split('/').pop().replace(/\.ts$/, '');
    add(
      specs.filter((s) => text.get(s).includes(`/${name}`)),
      2,
    );
  }
  const changed = specs.filter((s) => files.includes(`e2e/${s}`));
  const related = [...score]
    .filter(([s, n]) => n > 0 && !changed.includes(s))
    .sort((a, b) => b[1] - a[1])
    .map(([s]) => s);
  const scan = src.length > 0 || files.some((f) => f.startsWith('src/content/'));
  return { changed, related, scan };
}

/**
 * 在總量上限內決定要跑哪些測試。改到的測試檔整支跑（太大的抽樣）；有關的測試檔每支抽幾個，
 * 先抽不同段落的，不要同一段的好幾個尺寸，這樣同樣的時間能看到比較多地方。
 * 每支要多久看 scripts/ci/e2e-seconds.json（[手機, 桌機] 秒，0＝那個尺寸全部略過）；沒列的當成一個 4 秒。
 */
function plan({ changed, related, scan }, listing) {
  const seconds = JSON.parse(
    readFileSync(new URL('./ci/e2e-seconds.json', import.meta.url), 'utf8'),
  );
  const tests = new Map();
  for (const l of listing.split('\n')) {
    const m = /^\s+\[(\w+)\] › ([^:]+):(\d+):\d+ › (.*)$/.exec(l);
    if (!m) continue;
    const [, project, spec, line, title] = m;
    if (!tests.has(spec)) tests.set(spec, []);
    tests.get(spec).push({ project, line, id: `[${project}] › ${spec} › ${title}` });
  }
  const out = [];
  let left = BUDGET;
  const take = (spec, all) => {
    const known = seconds[spec];
    const list = (tests.get(spec) ?? []).map((t) => {
      const total = known?.[t.project === 'desktop' ? 1 : 0];
      const count = tests.get(spec).filter((x) => x.project === t.project).length;
      return { ...t, cost: total === undefined ? 4 : total / count };
    });
    const live = list.filter((t) => all || t.cost > 0);
    const sum = live.reduce((n, t) => n + t.cost, 0);
    let mine = live;
    if (!all || sum > Math.min(left, BUDGET / 3)) {
      const turn = new Map();
      mine = live
        .filter((t) => t.cost > 0)
        .map((t) => {
          const k = `${t.project}:${t.line}`;
          turn.set(k, (turn.get(k) ?? 0) + 1);
          return { ...t, turn: turn.get(k) };
        })
        .sort((a, b) => a.turn - b.turn)
        .slice(0, SAMPLE);
      while (mine.length > 1 && mine.reduce((n, t) => n + t.cost, 0) > BUDGET / 8) mine.pop();
    }
    const cost = mine.reduce((n, t) => n + t.cost, 0);
    if (!mine.length || cost > left) return;
    left -= cost;
    out.push(...mine.map((t) => t.id));
  };
  for (const s of changed) if (s !== SCAN && s !== SIZE) take(s, true);
  for (const s of related) if (s !== SCAN && s !== SIZE) take(s, false);
  if (scan || changed.includes(SCAN)) out.push(...(tests.get(SCAN) ?? []).map((t) => t.id));
  const total = [...tests.values()].reduce((n, l) => n + l.length, 0);
  return { ids: [...new Set(out)], total };
}

/** Windows 和 macOS 不分大小寫：兩個檔名只差大小寫，桌面版會建不起來。 */
function caseClash(sha) {
  const seen = new Map();
  const bad = [];
  for (const p of git('-c', 'core.quotepath=off', 'ls-tree', '-r', '--name-only', sha).split(
    '\n',
  )) {
    const k = p.toLowerCase();
    if (seen.has(k)) bad.push(`${seen.get(k)}\n${p}`);
    seen.set(k, p);
  }
  return bad;
}

async function check(sha) {
  const cache = join(resolve(git('rev-parse', '--git-common-dir')), 'prepush-ok');
  const tree = git('rev-parse', `${sha}^{tree}`);
  const base = tryGit('merge-base', sha, 'origin/main') || `${sha}^`;
  const files = git('-c', 'core.quotepath=off', 'diff', '--name-only', base, sha)
    .split('\n')
    .filter(Boolean);
  if (existsSync(join(cache, tree))) {
    console.log(`推送前檢查：${sha.slice(0, 7)} 的內容已經檢查過，直接推。`);
    return true;
  }
  if (!existsSync(join(root, 'node_modules/.bin/prettier'))) {
    console.error('推送前檢查：還沒裝套件，先跑 npm ci 再推。');
    return false;
  }
  const t0 = Date.now();
  console.log(
    `推送前檢查 ${sha.slice(0, 7)}（改了 ${files.length} 個檔案；大約 2～5 分鐘，指令的逾時請給 10 分鐘）`,
  );
  const tmp = mkdtempSync(join(tmpdir(), 'lawgame-push-'));
  const cwd = join(tmp, 'tree');
  const clean = () => {
    tryGit('worktree', 'remove', '--force', cwd);
    rmSync(tmp, { recursive: true, force: true });
  };
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'])
    process.once(sig, () => {
      clean();
      process.exit(1);
    });
  const report = (results) => {
    const bad = results.filter((r) => !r.pass);
    for (const r of bad)
      if (r.out)
        console.error(`\n── ${r.name} ──\n${r.out.trim().split('\n').slice(-60).join('\n')}`);
    if (bad.length)
      console.error(`\n沒過：${bad.map((r) => r.name).join('、')}。修好、commit 之後再推。`);
    return !bad.length;
  };
  try {
    git('worktree', 'add', '--detach', cwd, sha);
    symlinkSync(join(root, 'node_modules'), join(cwd, 'node_modules'), 'junction');
    const bin = (n) => join(root, 'node_modules', '.bin', n);
    const o = { cwd };
    const clash = caseClash(sha);
    const docs = files.every((f) => f.endsWith('.md'));
    const first = await Promise.all([
      run('格式', bin('prettier'), ['--check', '.', '--log-level', 'warn'], o),
      ...(docs
        ? []
        : [
            run('lint', bin('eslint'), ['.'], o),
            run('型別', bin('tsc'), ['-b'], o),
            run('單元測試、字型子集、劇本驗證', bin('vitest'), ['run', '--reporter=dot'], o),
            run('建置', bin('vite'), ['build', '--logLevel', 'warn'], o),
          ]),
      { name: '檔名大小寫相撞', pass: !clash.length, out: clash.join('\n') },
    ]);
    if (!report(first)) return false;

    if (!docs) {
      const web = files.some((f) =>
        /^(src|e2e|public)\/|^(index\.html|vite\.config\.ts|playwright\.config\.ts|package(-lock)?\.json)$/.test(
          f,
        ),
      );
      const exe = await chromium();
      const env = {
        CI: '',
        E2E_TIER: 'fast',
        PW_PREBUILT: '1',
        PW_PORT: String(await freePort()),
        PW_CHROMIUM: exe ?? '',
      };
      // 大小上限只讀建好的檔案，幾秒就有答案，不和瀏覽器測試一起排隊。
      const [listing, size] = await Promise.all([
        run('列出瀏覽器測試', bin('playwright'), ['test', '--list'], { cwd, env }),
        run(
          '主程式大小上限',
          bin('playwright'),
          ['test', SIZE, '--project=desktop', '--reporter=line', `--output=${join(tmp, 'size')}`],
          { cwd, env },
        ),
      ]);
      if (!report([listing, size])) return false;
      const none = { changed: [], related: [], scan: false };
      const { ids, total } = plan(web && exe ? pick(sha, base, files) : none, listing.out);
      if (web && !exe)
        console.error(
          '  ！這台沒有瀏覽器，瀏覽器測試沒有跑（npx playwright install chromium 可以裝）。',
        );
      const file = join(tmp, 'tests.txt');
      writeFileSync(file, ids.join('\n') + '\n');
      if (has('--list')) {
        console.log(ids.join('\n'));
        return true;
      }
      console.log(`  瀏覽器測試：挑 ${ids.length} 個（共 ${total} 個），其餘由 GitHub 上那一輪跑`);
      const r = ids.length
        ? await run(
            '瀏覽器測試',
            bin('playwright'),
            [
              'test',
              `--test-list=${file}`,
              `--workers=${Math.max(1, Math.min(4, availableParallelism()))}`,
              // 和 CI 一樣：失敗重跑一次，重跑才過的列在報告裡。
              '--retries=1',
              // 已經確定推不出去了，不用等全部跑完。
              '--max-failures=5',
              '--trace=off',
              '--reporter=dot',
              `--output=${join(tmp, 'results')}`,
            ],
            { cwd, env },
          )
        : { name: '瀏覽器測試', pass: true };
      if (!report([r])) return false;
      const flaky = /^ +\d+ flaky\n[\s\S]*?(?=^ +\d+ )/m.exec(r.out ?? '');
      if (flaky) console.log(`  重跑才過（不擋，請順手看一下）：\n${flaky[0]}`);
    }
    mkdirSync(cache, { recursive: true });
    // 只留最近的紀錄，不讓資料夾一直長。
    if (readdirSync(cache).length > 200) (rmSync(cache, { recursive: true }), mkdirSync(cache));
    writeFileSync(join(cache, tree), '');
    console.log(`推送前檢查通過（${Math.round((Date.now() - t0) / 1000)} 秒）`);
    return true;
  } finally {
    clean();
  }
}

let pass = true;
for (const sha of targets()) pass = (await check(sha)) && pass;
process.exitCode = pass ? 0 : 1;
