// Adapter that lets the design-system LivChat talk to the BYO-key transport. Sessions and
// messages live in this browser (localStorage, never the key). Plain chat only: Basewave's
// table actions are not wired to Liv on this branch, so no tools are sent.

import type { LivChatAdapter, LivKeyInfo, LivMessage, LivSession } from 'onelyf-design-system';
import { DEFAULT_MODEL, LIV_PROVIDERS, MODEL_CATALOG, isLivProvider } from './livProviders';
import type { ChatTurn, LivTransport } from './livTransport';

export const LIV_SYSTEM = [
  "You are Liv, the user's data partner inside Basewave.",
  'Basewave turns a pasted schema into realistic mock data and lets the user shape it as an editable table.',
  'Answer briefly and practically. You cannot change the table yourself in this version, so describe what the user can do.',
].join('\n');

const SESSIONS_KEY = 'basewave.liv.sessions';
const msgsKey = (id: string) => `basewave.liv.messages.${id}`;
const SESSION_ID = 'basewave-main';
const MAX_STORED = 60;

function load<T>(storage: Storage | null, k: string, fallback: T): T {
  try { const raw = storage?.getItem(k); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
function save(storage: Storage | null, k: string, v: unknown) {
  try { storage?.setItem(k, JSON.stringify(v)); } catch { /* blocked or full: keep going in memory */ }
}

export function createLivAdapter(
  transport: LivTransport,
  storage: Storage | null = typeof localStorage === 'undefined' ? null : localStorage,
): LivChatAdapter {
  const cache: Record<string, LivMessage[]> = {};
  const getMsgs = (id: string) => (cache[id] ??= load<LivMessage[]>(storage, msgsKey(id), []));
  const putMsgs = (id: string, m: LivMessage[]) => { cache[id] = m.slice(-MAX_STORED); save(storage, msgsKey(id), cache[id]); };
  let controller: AbortController | null = null;
  let seq = 0;
  const nextId = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;

  const info = async (): Promise<LivKeyInfo> => {
    const p = transport.getProvider();
    return {
      hasKey: transport.hasKey(),
      provider: p,
      model: transport.getModel() || null,
      availableProviders: LIV_PROVIDERS.map((x) => x.id),
      effort: null, mode: null, verbosity: null,
    };
  };

  return {
    sessions: {
      list: async () => {
        const stored = load<LivSession[]>(storage, SESSIONS_KEY, []);
        const sessions = stored.length ? stored : [{ id: SESSION_ID, title: 'Chat' }];
        return { ok: true, value: { sessions } };
      },
      create: async () => ({ ok: true, value: { id: SESSION_ID } }),
      rename: async () => ({ ok: true, value: undefined }),
      delete: async (id) => { putMsgs(id, []); return { ok: true, value: undefined }; },
    },
    messages: {
      list: async (id) => ({ ok: true, value: { messages: getMsgs(id) } }),
    },
    chat: {
      async send({ sessionId, text }, onChunk) {
        const history = getMsgs(sessionId);
        const userMsg: LivMessage = { id: nextId(), role: 'user', content: text };
        if (!transport.hasKey()) {
          // The message is kept, the chat shows its plain add-key state.
          putMsgs(sessionId, [...history, userMsg]);
          return { ok: false, error: { code: 'NO_KEY', message: 'NO_KEY' } };
        }
        const turns: ChatTurn[] = [...history, userMsg]
          .filter((m) => typeof m.content === 'string' && m.content)
          .map((m) => ({ role: m.role === 'liv' ? 'assistant' : 'user', content: m.content as string }));
        // Same-role neighbours (a stopped reply) are merged: some providers require alternation.
        const merged: ChatTurn[] = [];
        for (const t of turns) {
          const prev = merged[merged.length - 1];
          if (prev && prev.role === t.role) prev.content = `${prev.content}\n\n${t.content}`;
          else merged.push({ ...t });
        }
        while (merged.length && merged[0].role !== 'user') merged.shift();
        controller = new AbortController();
        const out = await transport.chat(LIV_SYSTEM, merged, controller.signal);
        controller = null;
        if (!out.ok) {
          putMsgs(sessionId, [...history, userMsg]);
          return { ok: false, error: { code: out.code === 'NO_KEY' ? 'NO_KEY' : out.code, message: out.message } };
        }
        onChunk(out.text);
        putMsgs(sessionId, [...history, userMsg, { id: nextId(), role: 'liv', content: out.text }]);
        return { ok: true };
      },
      abort: () => controller?.abort(),
    },
    key: {
      get: async () => ({ ok: true, value: await info() }),
      set: async (patch) => {
        if (patch.provider !== undefined && isLivProvider(patch.provider)) transport.setProvider(patch.provider);
        if (patch.apiKey !== undefined && patch.apiKey.trim()) transport.setKey(patch.apiKey);
        if (patch.model !== undefined) transport.setModel(patch.model);
        return { ok: true, value: await info() };
      },
      listModels: async () => {
        const p = transport.getProvider();
        const live = await transport.listModels();
        const models = live ?? MODEL_CATALOG[p];
        const cur = transport.getModel() || DEFAULT_MODEL[p];
        const withCur = cur && !models.some((m) => m.id === cur) ? [{ id: cur, label: cur }, ...models] : models;
        return { ok: true, value: { models: withCur, provider: p } };
      },
    },
  };
}
