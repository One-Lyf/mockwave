// Gate for qw-suite-chrome-sweep (cut 4), Basewave. Run in WebKit with the iPhone 14 profile
// (see the PR body). Not part of `npm test`: needs @playwright/test and a running dev server.
import { test, expect, type Page } from '@playwright/test';
import path from 'node:path';

const SHOTS = process.env.QW_SHOTS || path.resolve(__dirname, '../docs/quintessence/qw-suite');
const SIZES = [
  { w: 320, h: 700 },
  { w: 390, h: 844 },
  { w: 430, h: 932 },
  { w: 1280, h: 800 },
];

async function boot(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript((t) => localStorage.setItem('mockwave-theme', t), theme);
  await page.goto('/');
  await expect(page.locator('h1', { hasText: 'Basewave' })).toBeVisible();
  // Rows, Clear and the schema box live on the Schema to Mock tab.
  await page.getByRole('tab', { name: 'Schema to Mock' }).click();
}

for (const theme of ['light', 'dark'] as const) {
  for (const { w, h } of SIZES) {
    test(`basewave chrome ${w} ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: h });
      await boot(page, theme);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

      // Removed chrome is gone.
      const body = page.locator('body');
      await expect(body).not.toContainText('Your App\'s Data');
      await expect(body).not.toContainText('Free preview');
      await expect(body).not.toContainText('Ctrl Enter');
      await expect(body).not.toContainText('Step 1');
      await expect(body).not.toContainText('Nothing pasted yet');
      await expect(page.locator('.module-tag, .preview-pill, .kbd')).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Fewer Rows' })).toHaveCount(0);

      // About line appears exactly once, in the footer.
      await expect(page.getByText('About: free preview, part of WaveRider')).toHaveCount(1);
      await expect(page.locator('footer.mockwave-footer')).toContainText('part of WaveRider');

      // Theme is one icon button with no text label.
      const themeBtn = page.getByRole('button', { name: /^Theme:/ });
      await expect(themeBtn).toHaveCount(1);
      expect((await themeBtn.innerText()).trim()).toBe('');

      // Rows is a plain number field; Clear sits beside it.
      const rows = page.getByRole('spinbutton', { name: 'Rows' });
      await expect(rows).toHaveValue('5');
      await expect(page.locator('.qw-rows .qw-clear')).toHaveText('Clear');

      if (w < 769) {
        for (const loc of [themeBtn, rows, page.locator('.qw-rows .qw-clear')]) {
          const b = (await loc.boundingBox())!;
          expect(b.width).toBeGreaterThanOrEqual(43.5);
          expect(b.height).toBeGreaterThanOrEqual(43.5);
        }
      }

      // No horizontal scroll.
      const sw = await page.evaluate(() => ({ d: document.scrollingElement!.scrollWidth, i: window.innerWidth }));
      expect(sw.d).toBeLessThanOrEqual(sw.i);

      if (w === 390 || w === 1280) await page.screenshot({ path: path.join(SHOTS, `basewave-top-${w}-${theme}.png`) });

      // Footer text stays clear of the Liv bubble when scrolled to the end.
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      const clear = await page.evaluate(() => {
        const p = document.querySelector('footer.mockwave-footer p')!.getBoundingClientRect();
        const bubble = document.querySelector('.ds-livdock')?.getBoundingClientRect();
        if (!bubble || !bubble.width) return { ok: true, note: 'no bubble' };
        const hit = !(p.right < bubble.left || p.left > bubble.right || p.bottom < bubble.top || p.top > bubble.bottom);
        return { ok: !hit, note: JSON.stringify({ p: [p.left, p.top, p.right, p.bottom], b: [bubble.left, bubble.top, bubble.right, bubble.bottom] }) };
      });
      expect(clear.ok, clear.note).toBe(true);
      if (w === 390) await page.screenshot({ path: path.join(SHOTS, `basewave-footer-${w}-${theme}.png`) });
    });
  }
}

test('basewave functions kept: rows clamp, clear, ctrl+enter, theme cycles', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await boot(page, 'dark');
  const rows = page.getByRole('spinbutton', { name: 'Rows' });
  const clear = page.locator('.qw-rows .qw-clear');
  await expect(clear).toBeDisabled();
  await page.getByRole('button', { name: 'TypeScript' }).click();
  await expect(clear).toBeEnabled();
  // Real keystrokes (not fill): Backspace empties the field, then typing 8 gives exactly 8.
  const countIds = async () => (await page.locator('pre.code-output').innerText()).match(/\bid\b/g)!.length;
  await rows.click();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await expect(rows).toHaveValue('');
  await page.keyboard.type('8');
  await expect(rows).toHaveValue('8');
  await page.getByRole('button', { name: 'Generate Mock Data' }).click();
  await expect(page.locator('pre.code-output')).toContainText('mockRecipe');
  expect(await countIds()).toBe(8);
  // Empty on blur falls back to the last valid value.
  await rows.click();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await page.getByRole('textbox', { name: 'Schema' }).click();
  await expect(rows).toHaveValue('8');
  // Out of range clamps on Enter (high) and on blur (zero).
  await rows.click();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('99999');
  await page.keyboard.press('Enter');
  await expect(rows).toHaveValue('100');
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('0');
  await page.getByRole('textbox', { name: 'Schema' }).click();
  await expect(rows).toHaveValue('1');
  // A pending draft is committed by Generate itself (Ctrl+Enter from the schema box).
  await rows.click();
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await page.keyboard.type('3');
  await page.getByRole('textbox', { name: 'Schema' }).press('Control+Enter');
  expect(await countIds()).toBe(3);
  await clear.click();
  await expect(page.getByRole('textbox', { name: 'Schema' })).toHaveValue('');
  // Ctrl/Cmd+Enter still generates.
  await page.getByRole('button', { name: 'JSON Schema' }).click();
  await page.getByRole('textbox', { name: 'Schema' }).press('Control+Enter');
  await expect(page.locator('pre.code-output')).not.toContainText('mockRecipe');
  await expect(page.locator('pre.code-output')).toContainText('"minutes"');
  // Theme cycles and persists.
  const btn = page.getByRole('button', { name: /^Theme:/ });
  await expect(btn).toHaveAttribute('aria-label', /Dark/);
  await btn.click();
  await expect(btn).toHaveAttribute('aria-label', /System/);
  await btn.click();
  await expect(btn).toHaveAttribute('aria-label', /Light/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await page.evaluate(() => localStorage.getItem('mockwave-theme'))).toBe('light');
  await btn.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  void browserName;
});
