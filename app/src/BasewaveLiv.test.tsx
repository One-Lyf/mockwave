// @vitest-environment jsdom
// The real BasewaveLiv: the shared dock's bubble is present, a tap opens the panel with the
// shared chat, and minimizing returns to the bubble with the chat still mounted.
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import BasewaveLiv from './BasewaveLiv';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom has no matchMedia; the chat reads it for reduced-motion and mobile layout.
window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false, onchange: null })) as unknown as typeof window.matchMedia;

describe('BasewaveLiv', () => {
  it('mounts the shared bubble, opens on Cmd+K and keeps the chat mounted when collapsed', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(createElement(BasewaveLiv)); });
    expect(document.querySelectorAll('.ds-livdock-bubble').length).toBe(1);
    expect(document.querySelector('.ds-livdock-panel[data-open]')).toBeNull();
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true })); });
    expect(document.querySelector('.ds-livdock-panel[data-open] .lc-root')).not.toBeNull();
    expect(document.querySelectorAll('.ds-livdock-bubble').length).toBe(0);
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })); });
    expect(document.querySelector('.ds-livdock-panel[data-open]')).toBeNull();
    expect(document.querySelectorAll('.ds-livdock .lc-root').length).toBe(1); // still mounted
    expect(document.querySelectorAll('.ds-livdock-bubble').length).toBe(1);
    await act(async () => { root.unmount(); });
    host.remove();
  });

  it('Voice Mode does not claim Liv is listening while the shell cannot reply', async () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    await act(async () => { root.render(createElement(BasewaveLiv)); });
    await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true })); });
    const voice = document.querySelector<HTMLButtonElement>('button[aria-label="Voice Mode"]');
    expect(voice).not.toBeNull();
    await act(async () => { voice!.click(); });
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/is listening/i);
    expect(text).toContain('not connected in Basewave');
    await act(async () => { root.unmount(); });
    host.remove();
  });
});
