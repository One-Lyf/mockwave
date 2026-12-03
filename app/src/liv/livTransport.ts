// Bring-your-own-key transport for Liv in Basewave. The key is typed by the user, kept in this
// browser's localStorage only, and sent only to the chosen provider's own API host. It is never
// logged, never put in a URL, and never returned from keyStatus().
// AI is optional: with no key Basewave stays fully usable and the chat shows the add-key state.

import {
  DEFAULT_MODEL, OPENAI_COMPAT_BASE, PROVIDER_IDS, isLivProvider, type LivProvider,
} from './livProviders';

export interface ChatTurn { role: 'user' | 'assistant'; content: string }

export type ChatOutcome =
  | { ok: true; text: string }
  | { ok: false; code: 'NO_KEY' | 'HTTP' | 'NETWORK'; message: string };

export interface LivTransport {
  getProvider(): LivProvider;
  setProvider(p: LivProvider): void;
  hasKey(): boolean;
  setKey(key: string): void;
  clearKey(): void;
  getModel(): string;
  setModel(model: string): void;
  chat(system: string, turns: ChatTurn[], signal?: AbortSignal): Promise<ChatOutcome>;
  listModels(): Promise<{ id: string; label: string }[] | null>;
}

const PROVIDER_STORAGE = 'basewave.liv.provider';
const keyKey = (p: LivProvider) => `basewave.liv.key.${p}`;
const modelKey = (p: LivProvider) => `basewave.liv.model.${p}`;

function store(storage: Storage | null) {
  return {
    get(k: string): string | null { try { return storage?.getItem(k) ?? null; } catch { return null; } },
    set(k: string, v: string) { try { storage?.setItem(k, v); } catch { /* storage blocked: stay in memory only */ } },
    del(k: string) { try { storage?.removeItem(k); } catch { /* ignore */ } },
  };
}

export function createLivTransport(
  storage: Storage | null = typeof localStorage === 'undefined' ? null : localStorage,
  fetchFn: typeof fetch = (...a) => fetch(...a),
): LivTransport {
  const s = store(storage);
  const mem: Record<string, string> = {};
  const read = (k: string) => s.get(k) ?? mem[k] ?? null;
  const write = (k: string, v: string) => { mem[k] = v; s.set(k, v); };
  const del = (k: string) => { delete mem[k]; s.del(k); };

  const getProvider = (): LivProvider => {
    const p = read(PROVIDER_STORAGE);
    return isLivProvider(p) ? p : PROVIDER_IDS[0];
  };
  const getKey = () => read(keyKey(getProvider()));
  const getModel = () => read(modelKey(getProvider())) || DEFAULT_MODEL[getProvider()];

  const fail = (code: 'HTTP' | 'NETWORK', message: string): ChatOutcome => ({ ok: false, code, message });

  async function errorMessage(resp: Response): Promise<string> {
    // Provider error bodies describe the failure; they never echo the key. Keep it short.
    try {
      const j = await resp.json() as { error?: { message?: string } | string };
      const m = typeof j.error === 'string' ? j.error : j.error?.message;
      if (m) return m.slice(0, 240);
    } catch { /* fall through */ }
    return `The provider answered with status ${resp.status}.`;
  }

  return {
    getProvider,
    setProvider: (p) => { if (isLivProvider(p)) write(PROVIDER_STORAGE, p); },
    hasKey: () => !!getKey(),
    setKey: (key) => { const k = key.trim(); if (k) write(keyKey(getProvider()), k); },
    clearKey: () => del(keyKey(getProvider())),
    getModel,
    setModel: (m) => { const t = m.trim(); if (t) write(modelKey(getProvider()), t); else del(modelKey(getProvider())); },

    async chat(system, turns, signal) {
      const key = getKey();
      if (!key) return { ok: false, code: 'NO_KEY', message: 'NO_KEY' };
      const provider = getProvider();
      const model = getModel();
      if (!model) return fail('HTTP', 'Pick a model in the Brain menu first.');
      try {
        if (provider === 'anthropic') {
          const resp = await fetchFn('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              'x-api-key': key,
              'anthropic-version': '2023-06-01',
              'anthropic-dangerous-direct-browser-access': 'true',
            },
            body: JSON.stringify({ model, max_tokens: 1024, system, messages: turns }),
            signal,
          });
          if (!resp.ok) return fail('HTTP', await errorMessage(resp));
          const j = await resp.json() as { content?: { type: string; text?: string }[] };
          const text = (j.content ?? []).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
          return { ok: true, text: text || 'Liv had nothing to add.' };
        }
        const resp = await fetchFn(`${OPENAI_COMPAT_BASE[provider]}/chat/completions`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
          body: JSON.stringify({ model, messages: [{ role: 'system', content: system }, ...turns] }),
          signal,
        });
        if (!resp.ok) return fail('HTTP', await errorMessage(resp));
        const j = await resp.json() as { choices?: { message?: { content?: string } }[] };
        return { ok: true, text: j.choices?.[0]?.message?.content || 'Liv had nothing to add.' };
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return fail('NETWORK', 'Stopped.');
        return fail('NETWORK', 'Could not reach the provider. Check your connection and try again.');
      }
    },

    async listModels() {
      const key = getKey();
      if (!key) return null;
      const provider = getProvider();
      try {
        const resp = provider === 'anthropic'
          ? await fetchFn('https://api.anthropic.com/v1/models?limit=100', {
              headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
            })
          : await fetchFn(`${OPENAI_COMPAT_BASE[provider]}/models`, { headers: { authorization: `Bearer ${key}` } });
        if (!resp.ok) return null;
        const j = await resp.json() as { data?: { id: string; display_name?: string }[] };
        const skip = /embed|moderation|ocr|transcri|translate|whisper|tts|audio|imagen|image|veo|lyria|robotics|computer-use|live|aqa/i;
        const list = (j.data ?? []).map((m) => ({ id: m.id.replace(/^models\//, ''), label: m.display_name ?? m.id.replace(/^models\//, '') }))
          .filter((m) => !skip.test(m.id));
        return list.length ? list : null;
      } catch { return null; }
    },
  };
}
