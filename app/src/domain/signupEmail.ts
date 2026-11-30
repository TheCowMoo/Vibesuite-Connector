export interface SignupEmailVars {
  name?: string;
  email: string;
  workspaceName?: string;
  signupUrl: string;
  expiresAt: string;
}

export interface RenderedSignupEmail {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Dedicated signup email.
 *
 * Deliberately not the team-invite template: an external account signup must never be confused
 * with an internal team invite, and the one-time token must not run through an operator-editable
 * template. The body is plain text that is escaped first and linkified second.
 */
export function renderSignupEmail(vars: SignupEmailVars): RenderedSignupEmail {
  const name = String(vars.name || vars.email).trim() || vars.email;
  const workspace = String(vars.workspaceName || '').replace(/[\r\n]+/g, ' ').trim();
  const subject = workspace ? `Create your ${workspace} account` : 'Create your Vibesuite account';
  const text = [
    `Hi ${name},`,
    '',
    workspace
      ? `${workspace} has invited you to create your account.`
      : 'You have been invited to create your account.',
    '',
    `Finish signing up: ${vars.signupUrl}`,
    '',
    `This link works once and expires on ${vars.expiresAt}.`,
    "If you weren't expecting this, you can ignore this email.",
  ].join('\n');

  const escapedUrl = escapeHtml(vars.signupUrl);
  let bodyHtml = escapeHtml(text);
  if (escapedUrl) {
    bodyHtml = bodyHtml.split(escapedUrl).join(`<a href="${escapedUrl}">${escapedUrl}</a>`);
  }
  bodyHtml = bodyHtml.replace(/\r?\n/g, '<br>');

  return {
    subject,
    text,
    html:
      '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1A1F36;max-width:560px">' +
      bodyHtml +
      '</div>',
  };
}
