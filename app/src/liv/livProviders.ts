// Provider list for Liv's bring-your-own-key setup in Basewave. Provider-agnostic: the user
// picks a provider and supplies that provider's own key. Google stays in the list.
// Model ids follow Rackwave origin/main (livTransport MODEL_CATALOG); OpenAI takes a typed id.

export type LivProvider = 'anthropic' | 'openai' | 'gemini' | 'mistral'

export const LIV_PROVIDERS: { id: LivProvider; label: string }[] = [
  { id: 'anthropic', label: 'Anthropic' },
  { id: 'openai', label: 'OpenAI' },
  { id: 'gemini', label: 'Google' },
  { id: 'mistral', label: 'Mistral' },
];

export const PROVIDER_IDS: LivProvider[] = LIV_PROVIDERS.map((p) => p.id);

export const isLivProvider = (p: unknown): p is LivProvider =>
  typeof p === 'string' && (PROVIDER_IDS as string[]).includes(p);

export const MODEL_CATALOG: Record<LivProvider, { id: string; label: string }[]> = {
  anthropic: [
    { id: 'claude-haiku-4-5-20251001', label: 'Haiku 4.5 · Fastest / Cheapest' },
    { id: 'claude-sonnet-5', label: 'Sonnet 5 · Balanced (Default)' },
    { id: 'claude-opus-5-5', label: 'Opus 5.5 · Most Capable' },
  ],
  openai: [],
  gemini: [
    { id: 'gemini-3.1-pro-preview', label: '3.1 Pro · Most Capable (Default)' },
    { id: 'gemini-3.8-flash', label: '3.8 Flash · Fast' },
    { id: 'gemini-3.1-flash-lite', label: '3.1 Flash-Lite · Fastest / Cheapest' },
  ],
  mistral: [
    { id: 'mistral-large-latest', label: 'Large · Most Capable (Default)' },
    { id: 'mistral-medium-latest', label: 'Medium · Balanced' },
    { id: 'mistral-small-latest', label: 'Small · Fastest / Cheapest' },
  ],
};

export const DEFAULT_MODEL: Record<LivProvider, string> = {
  anthropic: 'claude-sonnet-5',
  openai: '',
  gemini: 'gemini-3.1-pro-preview',
  mistral: 'mistral-large-latest',
};

/** OpenAI-compatible chat endpoints (browser-direct). Anthropic has its own shape. */
export const OPENAI_COMPAT_BASE: Record<Exclude<LivProvider, 'anthropic'>, string> = {
  openai: 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  mistral: 'https://api.mistral.ai/v1',
};
