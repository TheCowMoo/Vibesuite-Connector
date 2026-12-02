/**
 * Platform staff are the people who run the hosted service (PLATFORM_STAFF_EMAILS). Clients can own
 * their own workspace, so a workspace role cannot tell the two apart; this list can.
 *
 * Staff see workspace management and Settings (AI provider, Zoom, branding, plan, system email).
 * Everyone else gets the client view, and the server refuses those endpoints for them.
 *
 * An empty list means "everyone is staff", so existing installs behave exactly as before until the
 * list is set.
 */
export function parseStaffEmails(raw: string | undefined): Set<string> {
  return new Set(
    String(raw || '')
      .split(/[,;\s]+/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isPlatformStaff(email: string | undefined, staff: Set<string>): boolean {
  if (!staff.size) return true;
  return Boolean(email) && staff.has(String(email).trim().toLowerCase());
}
