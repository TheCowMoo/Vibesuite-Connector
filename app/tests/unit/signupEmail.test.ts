import { describe, expect, it } from 'vitest';
import { renderSignupEmail } from '../../src/domain/signupEmail';

const vars = {
  name: 'Jane Doe',
  email: 'jane@example.com',
  workspaceName: 'Acme Events',
  signupUrl: 'https://connect.example.com/signup?token=abc123',
  expiresAt: '3 Dec 2026, 14:30 UTC',
};

describe('renderSignupEmail', () => {
  it('names the workspace and includes the one-time link', () => {
    const out = renderSignupEmail(vars);
    expect(out.subject).toBe('Create your Acme Events account');
    expect(out.text).toContain('Hi Jane Doe');
    expect(out.text).toContain('Acme Events has invited you');
    expect(out.text).toContain(vars.signupUrl);
    expect(out.text).toContain('works once');
    expect(out.text).toContain(vars.expiresAt);
  });

  it('turns the URL into a link', () => {
    const out = renderSignupEmail(vars);
    expect(out.html).toContain(`<a href="${vars.signupUrl}">${vars.signupUrl}</a>`);
  });

  it('escapes a hostile workspace name and display name', () => {
    const out = renderSignupEmail({
      ...vars,
      name: '<script>alert(1)</script>',
      workspaceName: '<b>Evil</b>',
    });
    expect(out.html).not.toContain('<script>');
    expect(out.html).not.toContain('<b>Evil</b>');
    expect(out.html).toContain('&lt;script&gt;');
    expect(out.html).toContain('&lt;b&gt;Evil&lt;/b&gt;');
  });

  it('keeps the subject on one line', () => {
    const out = renderSignupEmail({ ...vars, workspaceName: 'Acme\nEvents' });
    expect(out.subject).toBe('Create your Acme Events account');
  });

  it('falls back to the email when no name is supplied', () => {
    const out = renderSignupEmail({ ...vars, name: undefined });
    expect(out.text).toContain('Hi jane@example.com');
  });
});
