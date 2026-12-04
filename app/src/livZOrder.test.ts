// The Liv bubble sits UNDER modal sheets and dialogs: while the column or row editor sheet is
// open it owns the bottom edge, and its Done button must not be covered by the bubble.
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const css = readFileSync(new URL('./index.css', import.meta.url), 'utf8');
const z = (sel: string): number => {
  const m = new RegExp(`${sel.replace(/[.]/g, '\\.')}\\s*\\{[^}]*?z-index:\\s*(\\d+)`).exec(css);
  expect(m, `no z-index rule for ${sel}`).not.toBeNull();
  return Number(m![1]);
};

it('the bubble stacks below the modal sheet backdrop', () => {
  expect(z('.ds-livdock.bw-livdock-host')).toBeLessThan(z('.sheet-backdrop'));
});
