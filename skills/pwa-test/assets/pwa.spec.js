/*! pwa-skills: pwa-test/pwa.spec.js 1.2.1 (keep this line, then "npx github:pwalive/pwa-skills outdated" can compare) */
// Playwright tests for a PWA. From PWA Skills (MIT). https://www.pwa.live/projects/pwa-skills/
// Run them against a production build. Most frameworks have no service worker in development.
import { test, expect } from '@playwright/test';

// Your settings: the pages that people need again without a connection, the start page first. `shows` finds
// something that only this page has: a selector such as '#orders li', or a text such as 'text=Opening hours'.
// Until you write it here, the test of that page fails. A heading is no good sign: it stays when the list below it is lost.
const PAGES = [
  { path: '/', shows: '' },
];
const OFFLINE_PAGE = '[data-offline-fallback]';        // something that only your offline page has
const READY = 10000;                                   // milliseconds that a page may need to show its content

const START = PAGES[0].path;
const unknown = () => `${START.replace(/[^/]*$/, '')}never-visited-${Date.now()}`;
const manifestOf = async (page) => {
  await page.goto(START);
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  const response = await page.request.get(new URL(href, page.url()).href);
  expect(response.ok()).toBe(true);
  return { manifest: await response.json(), base: response.url() };
};
const controlled = async (page) => {
  await page.goto(START);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
};

test('the manifest has what an installable app needs', async ({ page }) => {
  const { manifest } = await manifestOf(page);
  expect(manifest.id, 'set id before launch').toBeTruthy();
  expect(manifest.name || manifest.short_name).toBeTruthy();
  expect(['standalone', 'fullscreen', 'minimal-ui']).toContain(manifest.display);
  const sizes = manifest.icons.map((icon) => icon.sizes);
  expect(sizes).toContain('192x192');
  expect(sizes).toContain('512x512');
});

test('every icon and the start page load', async ({ page }) => {
  const { manifest, base } = await manifestOf(page);
  for (const address of [manifest.start_url, ...manifest.icons.map((icon) => icon.src)]) {
    expect((await page.request.get(new URL(address, base).href)).ok(), address).toBe(true);
  }
});

for (const { path, shows } of PAGES) {
  test(`offline, ${path} shows its own content`, async ({ page, context, browserName }) => {
    expect(shows, `Write into "shows" at the top of this file what only ${path} shows, such as 'text=Opening hours' or '#orders li'`).toBeTruthy();
    test.skip(browserName === 'webkit', 'Playwright cannot take WebKit service workers offline reliably');
    const missing = [];
    const part = (request) => ['script', 'stylesheet'].includes(request.resourceType());
    page.on('requestfailed', (request) => { if (part(request) && !/abort/i.test(request.failure()?.errorText)) missing.push(request.url()); });
    // A worker can also answer with an error or with the offline page in place of a file.
    page.on('response', (response) => { if (part(response.request()) && (response.status() >= 400 || /html/.test(response.headers()['content-type']))) missing.push(response.url()); });
    await controlled(page);
    const address = new URL(path, page.url()).href;
    const own = page.locator(shows).first();
    const open = async () => {
      const response = await page.goto(path);
      await page.waitForTimeout(1000);                 // some pages replace their content when a request fails
      await expect(own, `${path} must show ${shows}`).toBeVisible({ timeout: READY });
      expect(response.ok(), `${path} answers with ${response.status()}`).toBe(true);
      await expect(page, 'PAGES needs the final address of a page').toHaveURL(address);
      await expect(page.locator(OFFLINE_PAGE).first()).toBeHidden();
      await expect.poll(() => own.evaluate((sign) => sign.naturalWidth), 'the picture did not load').not.toBe(0);
      return own.textContent();
    };
    // All pages in the order of the list, because a worker can also mix them up.
    let text;
    for (const other of PAGES) if (other.path === path) text = await open(); else await page.goto(other.path);
    // An address that does not exist must not show the same. Otherwise this test proves nothing.
    const compare = async () => {
      await page.goto(unknown()).catch(() => {});
      await expect(own.filter({ hasText: text }), `"${shows}" is not only on ${path}. Choose something that no other page has`).toHaveCount(0);
    };
    if (path !== START) await compare();
    await context.setOffline(true);
    // Only what the worker saved may count, not what the browser itself keeps for a while.
    if (browserName === 'chromium') await (await context.newCDPSession(page)).send('Network.clearBrowserCache');
    await compare();
    missing.length = 0;
    expect(await open()).toBe(text);
    expect(missing.filter((file) => file.startsWith(new URL('/', address).href)), 'files of this page that were not saved').toEqual([]);
  });
}

test('an unknown page shows our offline page', async ({ page, context, browserName }) => {
  test.skip(browserName === 'webkit', 'Playwright cannot take WebKit service workers offline reliably');
  await controlled(page);
  await context.setOffline(true);
  await page.goto(unknown());
  await expect(page.locator(OFFLINE_PAGE).first(), 'add data-offline-fallback to your offline page, or write into OFFLINE_PAGE what only that page has').toBeVisible({ timeout: READY });
});

test('the service worker file is never kept by the browser or a CDN', async ({ page }) => {
  await controlled(page);
  const url = await page.evaluate(() => navigator.serviceWorker.controller.scriptURL);
  const headers = (await page.request.get(url)).headers();
  expect(headers['cache-control'] || '').toMatch(/no-cache|no-store|max-age=0/);
});
