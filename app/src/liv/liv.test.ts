import { describe, expect, it } from 'vitest';
import { createLivTransport } from './livTransport';
import { createLivAdapter } from './livAdapter';
import { LIV_PROVIDERS } from './livProviders';

function memStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => m.get(k) ?? null, removeItem: (k) => { m.delete(k); }, setItem: (k, v) => { m.set(k, v); },
  };
}

describe('liv provider list', () => {
  it('keeps Google in the picker', () => {
    expect(LIV_PROVIDERS.map((p) => p.label)).toContain('Google');
  });
});

describe('liv transport and adapter', () => {
  it('with no key, chat reports NO_KEY and never calls the network', async () => {
    let calls = 0;
    const t = createLivTransport(memStorage(), (async () => { calls++; return new Response('{}'); }) as typeof fetch);
    const a = createLivAdapter(t, memStorage());
    const r = await a.chat.send({ sessionId: 's', text: 'hi' }, () => {});
    expect(r.ok).toBe(false);
    expect(!r.ok && r.error?.code).toBe('NO_KEY');
    expect(calls).toBe(0);
    const k = await a.key!.get();
    expect(k.ok && k.value.hasKey).toBe(false);
  });

  it('sends the key only to the chosen provider host and never returns it', async () => {
    const seen: { url: string; auth: string | null }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      const h = init.headers as Record<string, string>;
      seen.push({ url, auth: h.authorization ?? h['x-api-key'] ?? null });
      return new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const t = createLivTransport(memStorage(), f);
    const a = createLivAdapter(t, memStorage());
    await a.key!.set({ provider: 'gemini', apiKey: 'test-key-123', model: 'gemini-3.8-flash' });
    const chunks: string[] = [];
    const r = await a.chat.send({ sessionId: 's', text: 'hi' }, (c) => chunks.push(String(c)));
    expect(r.ok).toBe(true);
    expect(chunks).toEqual(['ok']);
    expect(seen[0].url).toContain('generativelanguage.googleapis.com');
    expect(seen[0].auth).toBe('Bearer test-key-123');
    const k = await a.key!.get();
    expect(JSON.stringify(k)).not.toContain('test-key-123');
  });

  it('surfaces a provider error as a plain message', async () => {
    const f = (async () => new Response(JSON.stringify({ error: { message: 'bad key' } }), { status: 401 })) as unknown as typeof fetch;
    const t = createLivTransport(memStorage(), f);
    t.setKey('x');
    const r = await createLivAdapter(t, memStorage()).chat.send({ sessionId: 's', text: 'hi' }, () => {});
    expect(!r.ok && r.error?.message).toBe('bad key');
  });
});
