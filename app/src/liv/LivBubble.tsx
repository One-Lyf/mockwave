// The floating Liv bubble for Basewave. Mount it once, anywhere in the app tree:
//   <LivBubble />
// The design-system LivDock owns the bubble and panel chrome; LivChat owns the conversation and
// its Brain menu (provider, model, bring-your-own key). With no key the bubble still opens and the
// chat shows a plain add-key message. Nothing else in Basewave depends on a key.
import { useMemo, useState } from 'react';
import { LivChat, LivDock, livChatStylesheet, type LivHat } from 'onelyf-design-system';
import { createLivAdapter } from './livAdapter';
import { createLivTransport } from './livTransport';
import './livBubble.css';

// No starter prompts on purpose: "Make Me a Groceries Table" and "Fill This With 20 Realistic
// Rows" need table actions (PR 32 storage, joins lane) that are not on this branch, so Liv offers
// plain chat only. Add them to `suggestions` when those actions land.
const HAT: LivHat = {
  name: 'Liv',
  glyph: 'live',
  accent: 'var(--sd-accent)',
  placeholder: 'Message Liv',
  description: 'Ask about your schema or your mock data.',
  enableAttachments: false,
  hideHeaderTitle: true,
};

// Maps Basewave's studio tokens (light and dark) onto the --ds-* tokens LivChat reads.
const TOKEN_CSS = `
.basewave-liv, .lc-root {
  --ds-bg: var(--sd-panel2);
  --ds-surface: var(--sd-panel);
  --ds-surface-hi: var(--sd-panel2);
  --ds-track: var(--sd-panel2);
  --ds-border: var(--sd-line);
  --ds-border-bright: var(--sd-line2);
  --ds-ink: var(--sd-text);
  --ds-mid: var(--sd-muted);
  --ds-dim: var(--sd-dim);
  --ds-primary: var(--sd-accent);
  --ds-on-primary: var(--sd-accent-ink);
  --ds-danger: var(--sd-danger);
  --ds-success: var(--sd-accent);
}
`;

export default function LivBubble() {
  const [open, setOpen] = useState(false);
  const [thinking, setThinking] = useState(false);
  const adapter = useMemo(() => createLivAdapter(createLivTransport()), []);
  return (
    <>
      <style>{livChatStylesheet + TOKEN_CSS}</style>
      <LivDock
        className="basewave-liv"
        panelClassName="basewave-liv-panel"
        open={open}
        onOpenChange={setOpen}
        thinking={thinking}
        ariaLabel="Open Liv Chat"
        title="Liv: drag to move, tap to open"
      >
        <LivChat
          hat={HAT}
          adapter={adapter}
          onState={(s) => setThinking(s.thinking)}
          onMinimize={() => setOpen(false)}
          onClose={() => setOpen(false)}
        />
      </LivDock>
    </>
  );
}
