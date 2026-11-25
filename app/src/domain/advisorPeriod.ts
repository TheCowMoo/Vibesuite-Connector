export const ADVISOR_DEFAULT_DAYS = 30;

/** Statistics windows are 1–365 days; anything missing or unreadable falls back to 30. */
export function clampAdvisorDays(value: unknown): number {
  if (value === undefined || value === null || value === '') return ADVISOR_DEFAULT_DAYS;
  const n = Number(value);
  if (!Number.isFinite(n)) return ADVISOR_DEFAULT_DAYS;
  return Math.min(365, Math.max(1, Math.floor(n)));
}
