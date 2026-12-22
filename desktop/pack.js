// 打包成 Steam 要的資料夾（不是安裝檔）：out/LawGame-<平台>-<架構>/。用法：node pack.js [win32|linux|darwin]
// darwin 是給自己人試玩的 Apple Silicon 版，只做臨時簽章，沒有公證，不拿去發行。
import { packager } from '@electron/packager';
import { flipFuses, FuseV1Options, FuseVersion } from '@electron/fuses';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const here = import.meta.dirname;
const platform = process.argv[2] ?? process.platform;

if (!fs.existsSync(path.join(here, 'web/index.html')))
  throw new Error('先跑 npm run web，把遊戲建置到 web/');

const [out] = await packager({
  dir: here,
  out: path.join(here, 'out'),
  overwrite: true,
  platform,
  arch: platform === 'darwin' ? 'arm64' : 'x64',
  name: 'LawGame',
  asar: true,
  icon: path.join(here, platform === 'darwin' ? 'icon.icns' : 'icon.ico'),
  // 執行時只要外殼四支程式和 web/；沒有任何執行期相依套件。
  ignore: (f) =>
    f !== '' && !/^\/(package\.json|(main|storage|web)\.js|preload\.cjs|web(\/|$))/.test(f),
  win32metadata: { ProductName: '合理懷疑', FileDescription: '合理懷疑' },
});

// 授權文字要跟著軟體走：字型是 OFL、音效與網頁套件各有授權；Electron 與 Chromium 的已經在資料夾裡。
const licenses = path.join(out, 'licenses');
fs.mkdirSync(licenses);
fs.copyFileSync(path.join(here, '../src/ui/fonts/OFL.txt'), path.join(licenses, 'fonts-OFL.txt'));
fs.copyFileSync(path.join(here, '../src/audio/LICENSES.md'), path.join(licenses, 'audio.md'));
const lock = JSON.parse(fs.readFileSync(path.join(here, '../package-lock.json'), 'utf8'));
const npm = Object.entries(lock.packages)
  .filter(([dir, p]) => dir && !p.dev && !p.devOptional && !p.optional)
  .map(([dir, p]) => {
    const root = path.join(here, '..', dir);
    const file = fs.readdirSync(root).find((f) => /^licen[cs]e/i.test(f));
    if (!file) throw new Error(`${dir} 沒有授權檔`);
    const text = fs.readFileSync(path.join(root, file), 'utf8').trim();
    return `${dir.replace(/^.*node_modules\//, '')} ${p.version}（${p.license}）\n\n${text}`;
  });
fs.writeFileSync(path.join(licenses, 'npm.txt'), `${npm.join(`\n\n${'-'.repeat(72)}\n\n`)}\n`);

await flipFuses(
  path.join(out, { win32: 'LawGame.exe', darwin: 'LawGame.app' }[platform] ?? 'LawGame'),
  {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
  },
);
// Apple Silicon 不執行沒有簽章的程式；改過開關（fuse）以後原本的臨時簽章失效，整包重簽一次。
if (platform === 'darwin')
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', path.join(out, 'LawGame.app')], {
    stdio: 'inherit',
  });
console.log(out);
