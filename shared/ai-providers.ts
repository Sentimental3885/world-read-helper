export const aiProviders = {
  deepseek: { label: 'DeepSeek', models: ['deepseek-flash', 'deepseek-v4-pro'] },
  openai: { label: 'OpenAI', models: ['gpt-5.4-mini', 'gpt-5.4'] },
  gemini: { label: 'Google Gemini', models: ['gemini-3.1-flash-lite', 'gemini-4-hydrogen'] },
} as const;

export type AiProvider = keyof typeof aiProviders;
export type AiProfile = { id: string; provider: AiProvider; model: string; hasKey: boolean };
export type AiSettings = { profiles: AiProfile[]; activeId: string | null };

export function isAiProvider(value: unknown): value is AiProvider {
  return typeof value === 'string' && Object.hasOwn(aiProviders, value);
}
