// @vitest-environment jsdom
/**
 * Component test: a pending row remove confirm must not survive Close Table (ui-1127 part 3).
 */
import { createElement, useState, act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';
import TableEditor from './TableEditor';
import type { BasewaveTable } from '../../engine/src';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const t = (name: string): BasewaveTable => ({
  name,
  columns: [{ id: 'c0', name: 'label', type: 'text' }],
  rows: [{ c0: 'a' }, { c0: 'b' }],
});

function Host() {
  const [table, setTable] = useState<BasewaveTable | null>(t('First'));
  return createElement(TableEditor, {
    table,
    onLoad: setTable,
    onChange: setTable,
    onClear: () => setTable(null),
    saveState: 'saved',
  });
}

const click = (el: Element | null) => {
  if (!el) throw new Error('missing control');
  act(() => {
    (el as HTMLElement).click();
  });
};
const byText = (root: HTMLElement, text: string) =>
  [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === text) ?? null;

describe('TableEditor pendingRemove', () => {
  it('clears the row remove confirm when the table is closed', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    act(() => root.render(createElement(Host)));

    click(host.querySelector('[aria-label="Remove row 1"]'));
    expect(host.textContent).toContain('Remove row 1?');
    click(byText(host, 'Close Table'));
    click(byText(host, 'Confirm Close'));
    expect(host.textContent).toContain('No table loaded');
    click(host.querySelector('.sample-btn'));
    expect(host.querySelector('[aria-label="Table name"]')).not.toBeNull();
    expect(host.textContent).not.toContain('Remove row 1?');
    act(() => root.unmount());
  });
});
