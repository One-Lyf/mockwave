import { useEffect, useMemo, useState } from 'react';
import { LivChat, LivDock, livChatStylesheet } from 'onelyf-design-system';
import { BASEWAVE_LIV_HAT, NOT_CONNECTED_VOICE_CAPTION, createBasewaveLivAdapter } from './livAdapter';

// The shared chat reads `--ds-*` tokens; Basewave defines `--sd-*` (studio-tokens.css, both
// themes). Mapped on the dock and the chat root so the bubble and the chat follow the app's
// light and dark themes with no second palette.
export const BASEWAVE_LIV_TOKEN_CSS = `
.ds-livdock, .lc-root {
  --ds-bg: var(--sd-panel);
  --ds-surface: var(--sd-bg);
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
  --ds-shadow-card: 0 4px 14px rgba(0, 0, 0, 0.25);
}
`;

/** Basewave's Liv entry point: the shared design-system dock (the floating Liv bubble). The dock
 *  stays mounted while collapsed so the thread survives minimizing. Cmd/Ctrl+K toggles it. */
export default function BasewaveLiv() {
  const [open, setOpen] = useState(false);
  const adapter = useMemo(createBasewaveLivAdapter, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); setOpen((v) => !v); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const collapse = () => setOpen(false);
  return (
    <>
      <style>{livChatStylesheet + BASEWAVE_LIV_TOKEN_CSS}</style>
      <LivDock
        className="bw-livdock-host"
        panelClassName="bw-liv-panel"
        open={open}
        onOpenChange={setOpen}
        ariaLabel="Open Liv Chat"
        title="Liv: drag to move, tap to open"
      >
        <LivChat hat={BASEWAVE_LIV_HAT} adapter={adapter} voiceCaption={NOT_CONNECTED_VOICE_CAPTION} onMinimize={collapse} onClose={collapse} />
      </LivDock>
    </>
  );
}
