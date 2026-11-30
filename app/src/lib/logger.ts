import pino from 'pino';
import { env } from '../config/env';

const TOKEN_QUERY_RE = /([?&](?:token|key|secret)=)[^&#]*/gi;

/** Keep bearer tokens and webhook keys out of request logs. */
export function redactTokenQuery(url: string): string {
  return String(url ?? '').replace(TOKEN_QUERY_RE, '$1[REDACTED]');
}

export const logger = pino({
  level: env.LOG_LEVEL,
  transport: env.NODE_ENV === 'development' ? { target: 'pino-pretty' } : undefined,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      '*.authorization',
      '*.cookie',
      '*.password',
      '*.confirmPassword',
      '*.currentPassword',
      '*.newPassword',
      '*.token',
      '*.apiToken',
      '*.apiKey',
      '*.secret',
      '*.signupUrl',
      '*.inviteUrl',
    ],
    censor: '[REDACTED]',
  },
  serializers: {
    req(req: { id?: string; method?: string; url?: string; remoteAddress?: string }) {
      return {
        id: req.id,
        method: req.method,
        url: redactTokenQuery(req.url ?? ''),
        remoteAddress: req.remoteAddress,
      };
    },
  },
});
