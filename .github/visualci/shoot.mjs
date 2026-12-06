// Screenshots every docs page of the docs site, and the search dialog, for VisualCI.
import { createRequire } from 'node:module';
import { mkdir } from 'node:fs/promises';

const require = createRequire(process.env.PW_DIR + '/');
const { chromium } = require('playwright');

const base = 'http://localhost:3000';
const out = process.argv[2];
await mkdir(out, { recursive: true });

const sitemap = await (await fetch(base + '/sitemap.xml')).text();
const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
  .map((m) => new URL(m[1]).pathname)
  .filter((p) => p.startsWith('/docs'));
console.log(`${paths.length} docs pages`);

const css = '*, *::before, *::after { transition: none !important; animation: none !important; caret-color: transparent !important; }';
const name = (p) => p.replace(/^\/|\/$/g, '').replaceAll('/', '--') || 'index';

const browser = await chromium.launch();

async function settle(page) {
  await page.addStyleTag({ content: css });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState('networkidle').catch(() => {});
}

// Every docs page, full page, desktop, light.
const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'light', reducedMotion: 'reduce' });
let failed = 0;
const queue = [...paths];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    const page = await context.newPage();
    for (let p; (p = queue.shift()); ) {
      try {
        await page.goto(base + p, { waitUntil: 'load', timeout: 60000 });
        await settle(page);
        await page.screenshot({ path: `${out}/${name(p)}.png`, fullPage: true });
      } catch (e) {
        failed++;
        console.log(`failed ${p}: ${e.message.split('\n')[0]}`);
      }
    }
    await page.close();
  }),
);
await context.close();

// The search dialog, open on /docs, at desktop, phone landscape and phone portrait, light and dark.
const viewports = { desktop: [1280, 800], 'phone-landscape': [844, 390], 'phone-portrait': [390, 844] };
for (const [label, [width, height]] of Object.entries(viewports)) {
  for (const scheme of ['light', 'dark']) {
    const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    await page.goto(base + '/docs', { waitUntil: 'load' });
    await settle(page);
    // The hotkey listens for e.key === 'k'; retry until the page has hydrated.
    const dialog = page.getByRole('dialog');
    for (let i = 0; i < 20 && !(await dialog.isVisible()); i++) {
      await page.keyboard.press('Control+k');
      await page.waitForTimeout(500);
    }
    await dialog.waitFor();
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/search-dialog--${label}-${scheme}.png` });
    await ctx.close();
  }
}

await browser.close();
console.log(`done, ${failed} failed`);
