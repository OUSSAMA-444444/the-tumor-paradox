import { defineConfig } from '@playwright/test'

const showcase = process.env.TUMOR_SHOWCASE === '1'

export default defineConfig({
  testDir: 'test',
  testMatch: showcase ? '**/showcase.spec.ts' : '**/*.spec.ts',
  testIgnore: showcase ? [] : ['**/showcase.spec.ts'],
  use: {
    baseURL: 'http://127.0.0.1:5182',
    channel: 'chrome',
  },
  webServer: {
    command: (showcase ? 'npm run build:showcase && npm run preview -- --mode showcase' : 'npm run build && npm run preview --') + ' --host 127.0.0.1 --port 5182 --strictPort',
    url: 'http://127.0.0.1:5182',
    reuseExistingServer: false,
  },
})
