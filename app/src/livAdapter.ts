// Basewave's Liv adapter for the shared onelyf-design-system <LivChat>.
//
// Basewave has no Liv backend yet (the chat rollout is its own node). Until it lands this adapter
// is an honest shell: threads live in memory for the session, and a send reports plainly that Liv
// is not connected here, instead of faking a reply. Swapping in the real adapter changes nothing
// in the dock or the page around it.
import type { LivChatAdapter, LivHat, LivMessage, LivSession } from 'onelyf-design-system';

export const NOT_CONNECTED = 'Liv is not connected in Basewave yet. Your schemas and tables are not affected.';

export const BASEWAVE_LIV_HAT: LivHat = {
  name: 'Liv',
  glyph: 'live',
  accent: 'var(--sd-accent)',
  placeholder: 'Ask Liv',
  description: 'Liv will help you shape schemas and mock data here. She is not connected in Basewave yet.',
  // Nothing behind these yet: no key panel, no attachments, no starter prompts that would send.
  enableKey: false,
  enableAttachments: false,
  hideHeaderTitle: true,
};

export function createBasewaveLivAdapter(): LivChatAdapter {
  const sessions: LivSession[] = [];
  const messages = new Map<string, LivMessage[]>();
  let seq = 0;
  return {
    sessions: {
      async list() { return { ok: true, value: { sessions: [...sessions] } }; },
      async create(title) {
        const id = `bw-liv-${++seq}`;
        sessions.unshift({ id, title: title ?? null });
        messages.set(id, []);
        return { ok: true, value: { id } };
      },
      async rename(id, title) {
        const s = sessions.find((x) => x.id === id);
        if (s) s.title = title;
        return { ok: true, value: undefined };
      },
      async delete(id) {
        const i = sessions.findIndex((x) => x.id === id);
        if (i >= 0) sessions.splice(i, 1);
        messages.delete(id);
        return { ok: true, value: undefined };
      },
    },
    messages: {
      async list(sessionId) { return { ok: true, value: { messages: [...(messages.get(sessionId) ?? [])] } }; },
    },
    chat: {
      async send() { return { ok: false, error: { message: NOT_CONNECTED } }; },
    },
  };
}

/** Voice Mode's caption in the shell: the shared chat would otherwise say "Liv is listening", but
 *  nothing here can reply yet. Honest instead: words fill the message, nothing is answered. */
export const NOT_CONNECTED_VOICE_CAPTION = 'Liv is not connected in Basewave yet. Voice only fills the message; nothing is answered.';
