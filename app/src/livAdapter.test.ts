import { describe, expect, it } from 'vitest';
import { NOT_CONNECTED, createBasewaveLivAdapter } from './livAdapter';

describe('Basewave Liv adapter (honest shell until the Liv backend lands)', () => {
  it('creates, lists, renames and deletes threads in memory', async () => {
    const a = createBasewaveLivAdapter();
    expect(await a.sessions.list()).toEqual({ ok: true, value: { sessions: [] } });
    const created = await a.sessions.create('First');
    if (!created.ok) throw new Error('create failed');
    const id = created.value.id;
    await a.sessions.rename(id, 'Renamed');
    const listed = await a.sessions.list();
    expect(listed.ok && listed.value.sessions).toEqual([{ id, title: 'Renamed' }]);
    expect(await a.messages.list(id)).toEqual({ ok: true, value: { messages: [] } });
    await a.sessions.delete(id);
    const after = await a.sessions.list();
    expect(after.ok && after.value.sessions).toEqual([]);
  });

  it('a send says Liv is not connected and never fakes a reply', async () => {
    const a = createBasewaveLivAdapter();
    const chunks: unknown[] = [];
    const r = await a.chat.send({ sessionId: 'x', text: 'hi' }, (c) => chunks.push(c));
    expect(r).toEqual({ ok: false, error: { message: NOT_CONNECTED } });
    expect(chunks).toEqual([]);
  });

  it('two adapters do not share threads', async () => {
    const a = createBasewaveLivAdapter();
    const b = createBasewaveLivAdapter();
    await a.sessions.create('A');
    const lb = await b.sessions.list();
    expect(lb.ok && lb.value.sessions).toEqual([]);
  });
});
