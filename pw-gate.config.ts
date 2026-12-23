import base from './playwright.sweep.config';
export default {
  ...base,
  fullyParallel: true,
  retries: 0,
  reporter: 'list',
  outputDir: process.env.OUT || '/tmp/gate-out',
  use: {
    ...base.use,
    trace: 'off',
    screenshot: 'only-on-failure',
    launchOptions: { executablePath: '/opt/pw-browsers/chromium', args: ['--no-sandbox'] },
  },
};
