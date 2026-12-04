// Production build at 390x844: with the column editor sheet open, the Liv bubble must not
// cover the sheet's Done button (hit-test the Done centre).
//   npm run build ; PLAYWRIGHT=/path/to/playwright-core node app/e2e-sheet-probe.cjs [shotDir]
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const fs = require('node:fs'); const path = require('node:path');
const ORIGIN = process.env.ORIGIN;
const DIST = path.resolve(__dirname, '..', 'dist');
const shots = process.argv[2] || '.';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
(async () => {
  const b = await chromium.launch(); let bad = 0;
  for (const theme of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
    await ctx.route('**/*', (r) => {
      const u = new URL(r.request().url());
      if (u.origin !== ORIGIN) return r.abort();
      const fp = path.join(DIST, u.pathname === '/' ? '/index.html' : u.pathname);
      if (!fp.startsWith(DIST) || !fs.existsSync(fp)) return r.fulfill({ status: 404, body: '' });
      return r.fulfill({ status: 200, contentType: MIME[path.extname(fp)] || 'application/octet-stream', body: fs.readFileSync(fp) });
    });
    await ctx.addInitScript((t) => { try { localStorage.setItem('mockwave-theme', t); } catch {} }, theme);
    const p = await ctx.newPage();
    await p.goto(`${ORIGIN}/`, { waitUntil: 'load' });
    await p.locator('.sample-btn').first().click();
    await p.locator('.col-chip').first().click();
    await p.locator('.sheet-actions').waitFor();
    const r = await p.evaluate(() => {
      const d = [...document.querySelectorAll('.sheet-actions button')].find((x) => /done/i.test(x.textContent));
      const q = d.getBoundingClientRect(); const top = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
      return { onDone: d === top || d.contains(top), hit: top && (top.className || top.tagName) };
    });
    console.log(`${r.onDone ? 'PASS' : 'FAIL'} ${theme} Done reachable (hit: ${r.hit})`);
    if (!r.onDone) bad++;
    await p.screenshot({ path: path.join(shots, `after-390-${theme}-sheet.png`) });
    await ctx.close();
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
