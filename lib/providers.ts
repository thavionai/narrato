// Bring-your-own-key AI providers, mirroring the meeting-ai setup.
// The key is stored only in the user's browser (localStorage) and sent
// per-request through /api/ai straight to the provider.

export interface AIProvider {
  id: 'anthropic' | 'openai' | 'google' | 'groq';
  label: string;
  blurb: string;
  placeholder: string;
  keyUrl: string;
  model: string;
  /** OpenAI-compatible base URL. Anthropic uses the official SDK instead. */
  baseURL?: string;
  maxTokensParam?: 'max_tokens' | 'max_completion_tokens';
}

export const PROVIDERS: AIProvider[] = [
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    blurb: 'Excellent summaries and warm, kid-friendly storytelling',
    placeholder: 'sk-ant-...',
    keyUrl: 'https://console.anthropic.com/settings/keys',
    model: 'claude-haiku-4-5',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    blurb: 'Fast, capable general-purpose model',
    placeholder: 'sk-...',
    keyUrl: 'https://platform.openai.com/api-keys',
    model: 'gpt-5.4-mini',
    baseURL: 'https://api.openai.com/v1',
    maxTokensParam: 'max_completion_tokens',
  },
  {
    id: 'google',
    label: 'Google Gemini',
    blurb: 'Generous free tier — good first choice to try AI features',
    placeholder: 'AIza...',
    keyUrl: 'https://aistudio.google.com/apikey',
    model: 'gemini-2.5-flash',
    baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai',
    maxTokensParam: 'max_tokens',
  },
  {
    id: 'groq',
    label: 'Groq',
    blurb: 'Extremely fast open-source models, free tier available',
    placeholder: 'gsk_...',
    keyUrl: 'https://console.groq.com/keys',
    model: 'llama-3.3-70b-versatile',
    baseURL: 'https://api.groq.com/openai/v1',
    maxTokensParam: 'max_tokens',
  },
];
