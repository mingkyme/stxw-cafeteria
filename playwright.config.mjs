import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests/browser',
  workers: 1,
  use: {baseURL:'http://127.0.0.1:4174/site/', browserName:'chromium', timezoneId:'America/Los_Angeles'},
  webServer: {command:'python3 -m http.server 4174 --bind 127.0.0.1', url:'http://127.0.0.1:4174/site/', reuseExistingServer:!process.env.CI},
  projects: [{name:'desktop',use:{viewport:{width:1280,height:900}}},{name:'mobile',use:{viewport:{width:390,height:844},isMobile:true,hasTouch:true}}],
  reporter:'list'
});
