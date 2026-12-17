import path from 'node:path';
import axios from 'axios';
import pino from 'pino';
import { env } from '../config/env';
import { createAlerter, describeLogCall } from './alerts';

const TOKEN_QUERY_RE = /([?&](?:token|key|secret)=)[^&#]*/gi;

/** Keep bearer tokens and webhook keys out of request logs. */
export function redactTokenQuery(url: string): string {
  return String(url ?? '').replace(TOKEN_QUERY_RE, '$1[REDACTED]');
}

const alerter = env.ALERT_WEBHOOK_URL
  ? createAlerter({
      // "api" or "worker", from the entry file (dist/api/server.js, dist/workers/syncWorker.js).
      service: /worker/i.test(path.basename(process.argv[1] ?? '')) ? 'worker' : 'api',
      send: (payload) => axios.post(env.ALERT_WEBHOOK_URL as string, payload, { timeout: 10000 }),
    })
  : undefined;

export const logger = pino({
  level: env.LOG_LEVEL,
  // pino rejects `hooks: undefined`, so the key is only present when alerts are configured.
  ...(alerter
    ? {
        hooks: {
          logMethod(args, method, level) {
            // 50 = error, 60 = fatal.
            if (level >= 50) {
              const { message, detail } = describeLogCall(args);
              alerter.notify(level >= 60 ? 'fatal' : 'error', message, detail);
            }
            method.apply(this, args);
          },
        },
      }
    : {}),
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
