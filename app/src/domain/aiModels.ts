/**
 * Model names the AI providers have switched off, and what to call instead.
 *
 * Settings → AI stores the model name it was saved with, so a workspace set up while
 * `claude-3-5-sonnet-latest` or `gemini-1.5-flash` was the default kept sending that name after
 * the provider retired it, and every AI feature in that workspace failed. Stored names are
 * translated when settings are read, so those workspaces work again without anyone re-saving.
 *
 * Checked against the providers' deprecation pages on 2026-12-17. `from` is the first day the old
 * name stops working; before it, the stored name is left alone.
 */
interface Retirement {
  replacement: string;
  /** ISO date the old name stops working. Omitted when it already has. */
  from?: string;
}

const RETIRED: Record<string, Retirement> = {
  // Anthropic retired the Sonnet 3.5 models on 2025-10-28.
  'claude-3-5-sonnet-latest': { replacement: 'claude-sonnet-5-5' },
  'claude-3-5-sonnet-20241022': { replacement: 'claude-sonnet-5-5' },
  'claude-3-5-sonnet-20240620': { replacement: 'claude-sonnet-5-5' },
  // Google shut the Gemini 1.5 line down in 2025.
  'gemini-1.5-flash': { replacement: 'gemini-3.8-flash' },
  'gemini-1.5-flash-latest': { replacement: 'gemini-3.8-flash' },
  'gemini-1.5-flash-002': { replacement: 'gemini-3.8-flash' },
  // OpenAI shuts gpt-4o-mini down on 2027-01-14 and names gpt-6-luna as the replacement.
  'gpt-4o-mini': { replacement: 'gpt-6-luna', from: '2027-01-14' },
  'gpt-4o-mini-2024-07-18': { replacement: 'gpt-6-luna', from: '2027-01-14' },
};

/** The name to send to the provider for a stored model name. */
export function replaceRetiredModel(model: string, now: Date = new Date()): string {
  const retired = RETIRED[model];
  if (!retired) return model;
  if (retired.from && now.getTime() < Date.parse(`${retired.from}T00:00:00Z`)) return model;
  return retired.replacement;
}
