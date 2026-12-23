// 建置桌面版要用的遊戲：預設只收第一集（使用者 2026-12-22：Steam 首發第一集免費）。
import { execSync } from 'node:child_process';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
execSync('npm run build -- --outDir desktop/web --emptyOutDir', {
  cwd: root,
  stdio: 'inherit',
  env: { LAWGAME_EPISODES: '1', LAWGAME_HIRES: '1', ...process.env },
});
