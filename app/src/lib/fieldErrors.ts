import type { ZodError } from 'zod';

/**
 * Validation errors keyed by the full dotted path ("event.start", "senders.0.quota") so the panel can
 * highlight the exact input. Zod's `flatten().fieldErrors` keeps only the top-level key ("event"),
 * which left the panel pointing at a whole section. Problems with the object itself go under "_form".
 */
export function zodFieldErrors(error: ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length ? issue.path.join('.') : '_form';
    (out[key] ??= []).push(issue.message);
  }
  return out;
}
