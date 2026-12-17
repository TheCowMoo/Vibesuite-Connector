import 'dotenv/config';
import { z } from 'zod';

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  /** Upper bound on a SIGTERM/SIGINT shutdown before the process is forced to exit. */
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(150000),
  REDIS_URL: z.string().default('redis://127.0.0.1:6379'),
  /**
   * Addresses of the reverse proxies in front of the API, comma-separated: IPs, CIDR ranges, or
   * the names `loopback`, `linklocal`, `uniquelocal` (every private range, which covers the Docker
   * network nginx lives on). X-Forwarded-For is only believed when the request really came from one
   * of these, so a visitor cannot forge their address. Empty trusts nothing and uses the socket
   * address: right when nothing proxies the API.
   */
  TRUSTED_PROXIES: z.string().default(''),

  // Public base URL (origin) used for OAuth redirect URIs and dashboard links.
  OAUTH_BASE_URL: z.string().url(),
  // Global Google push notification endpoint.
  GOOGLE_WEBHOOK_URL: z.string().url(),

  // OAuth app credentials (required only for OAuth onboarding flows).
  GOOGLE_OAUTH_CLIENT_ID: z.string().optional(),
  GOOGLE_OAUTH_CLIENT_SECRET: z.string().optional(),
  GOOGLE_OAUTH_REDIRECT_PATH: z.string().default('/oauth/google/callback'),
  GHL_OAUTH_CLIENT_ID: z.string().optional(),
  GHL_OAUTH_CLIENT_SECRET: z.string().optional(),
  GHL_OAUTH_REDIRECT_PATH: z.string().default('/oauth/ghl/callback'),

  // Zoom user-managed General App (the optional per-connection authorisation). The
  // server-to-server credentials live in Settings → Video conferencing, not here.
  ZOOM_OAUTH_CLIENT_ID: z.string().optional(),
  ZOOM_OAUTH_CLIENT_SECRET: z.string().optional(),
  ZOOM_OAUTH_REDIRECT_PATH: z.string().default('/oauth/zoom/callback'),
  /** Optional: pin the scopes on the authorise URL. Empty means "use whatever the Zoom app allows". */
  ZOOM_OAUTH_SCOPES: z.string().default(''),

  // Encryption key for stored credentials (recommended in production).
  CREDENTIALS_ENCRYPTION_KEY: z.string().optional(),

  // Legacy / seed connection defaults (optional — used by the seed script only).
  GOOGLE_CALENDAR_ID: z.string().optional(),
  GOOGLE_SERVICE_ACCOUNT_FILE: z.string().optional(),
  GOOGLE_SERVICE_ACCOUNT_EMAIL: z.string().optional(),
  GOOGLE_SERVICE_ACCOUNT_KEY: z.string().optional(),
  GOOGLE_SUBJECT: z.string().optional(),

  // GHL (shared defaults / seed).
  GHL_BASE_URL: z.string().url().default('https://services.leadconnectorhq.com'),
  GHL_VERSION: z.string().default('2021-07-28'),
  GHL_LOCATION_ID: z.string().optional(),
  GHL_API_TOKEN: z.string().optional(),
  GHL_WEBHOOK_YES: z.string().url().optional(),
  GHL_WEBHOOK_MAYBE: z.string().url().optional(),
  GHL_WEBHOOK_NO: z.string().url().optional(),
  GHL_RSVP_CUSTOM_FIELD_ID: z.string().optional(),

  // GHL Email Verification (pre-send deliverability check via POST /email/verify).
  // This is not a bounce metric: Google Calendar invitations still do not expose delivery/bounce.
  EMAIL_VERIFY_QUEUE_NAME: z.string().default('email-verify-queue'),
  EMAIL_VERIFY_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(3),
  EMAIL_VERIFY_CACHE_DAYS: z.coerce.number().int().min(1).default(30),
  EMAIL_VERIFY_MAX_PER_RUN: z.coerce.number().int().min(1).default(10000),
  /** Display-only estimate; GHL bills the location wallet at its own rate. */
  EMAIL_VERIFY_COST_PER_1000: z.coerce.number().min(0).default(2.5),

  /** Historical Copy Coach feature-pattern cache. Patterns are observational and refreshed hourly. */
  COPY_PATTERNS_CACHE_MINUTES: z.coerce.number().int().min(1).default(60),
  /** Optional live copy research. Off by default so a click cannot create surprise API spend. */
  COPY_RESEARCH_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  COPY_RESEARCH_PROVIDER: z.enum(['tavily']).default('tavily'),
  COPY_RESEARCH_API_KEY: z.string().optional(),
  COPY_RESEARCH_MAX_SOURCES: z.coerce.number().int().min(1).max(10).default(5),
  COPY_RESEARCH_CACHE_HOURS: z.coerce.number().int().min(1).default(168),

  WATCH_TTL_SECONDS: z.coerce.number().int().positive().default(2592000),
  WATCH_RENEWAL_THRESHOLD_DAYS: z.coerce.number().int().positive().default(5),
  WATCH_RENEWAL_CHECK_INTERVAL_MS: z.coerce.number().int().positive().default(86400000),
  LOCK_TTL_SECONDS: z.coerce.number().int().positive().default(5),
  SYNC_QUEUE_NAME: z.string().default('sync-queue'),
  WORKER_CONCURRENCY: z.coerce.number().int().positive().default(5),
  METRICS_PORT: z.coerce.number().int().min(0).default(9090),
  SYNC_RETRY_ATTEMPTS: z.coerce.number().int().positive().default(5),
  SYNC_BACKOFF_DELAY_MS: z.coerce.number().int().positive().default(2000),
  // Large-list AI segmentation runs in the worker. Batches keep each request small enough for
  // provider context/output limits; a 100k list is roughly 200 requests at the default size.
  LIST_SEGMENT_QUEUE_NAME: z.string().default('list-segment-queue'),
  LIST_SEGMENT_BATCH_SIZE: z.coerce.number().int().min(50).max(2000).default(500),
  LIST_SEGMENT_TAXONOMY_SAMPLE: z.coerce.number().int().min(20).max(2000).default(500),
  LIST_SEGMENT_AI_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(4),
  LIST_SEGMENT_JOB_CONCURRENCY: z.coerce.number().int().min(1).max(5).default(1),
  LIST_SEGMENT_STATUS_TTL_HOURS: z.coerce.number().int().positive().default(168),
  LIST_SEGMENT_CHECKPOINT_TTL_HOURS: z.coerce.number().int().positive().default(24),
  // Contact-list uploads. Large files are sent in chunks, so these are storage/validation
  // ceilings rather than one HTTP body limit. Keep the chunk size below the 25 MB edge limit.
  LIST_MAX_ROWS: z.coerce.number().int().min(1).max(500_000).default(100_000),
  LIST_MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(1024).default(100),
  LIST_UPLOAD_CHUNK_MB: z.coerce.number().int().min(1).max(8).default(4),
  LIST_UPLOAD_TTL_MINUTES: z.coerce.number().int().min(5).max(1440).default(60),
  // Catch-up sweep so a dropped push notification cannot strand an RSVP. 0 disables it.
  SYNC_RECONCILE_INTERVAL_MS: z.coerce.number().int().min(0).default(900000),
  INVITE_DELAY_MS: z.coerce.number().int().min(0).default(300),
  /**
   * Hard ceiling on one Calendar event's guest list. A blast is one event per account, but Google
   * still has a maximum number of attendees; past this we split only at the provider limit.
   */
  MAX_EVENT_ATTENDEES: z.coerce.number().int().min(1).default(3000),
  /** How often the worker looks for a due round of a scheduled (batched) invitation. */
  INVITE_SCHEDULE_TICK_INTERVAL_MS: z.coerce.number().int().positive().default(60000),
  ATTENDANCE_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(900000),
  ATTENDANCE_FETCH_DELAY_MIN: z.coerce.number().int().min(0).default(15),
  ATTENDANCE_MIN_SECONDS: z.coerce.number().int().min(0).default(60),
  /** How many contacts are updated in parallel during attendance delivery. */
  ATTENDANCE_DISPATCH_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(5),
  /** Attendees per AI routing request. Smaller batches are easier for the model to follow. */
  ATTENDANCE_AI_BATCH_SIZE: z.coerce.number().int().min(1).max(100).default(25),
  ATTENDANCE_MATCH_MODE: z.enum(['email', 'email_or_name']).default('email'),
  GHL_TAG_ATTENDED: z.string().default('attended'),
  GHL_TAG_NO_SHOW: z.string().default('no-show'),
  GHL_TAG_NOT_INVITED: z.string().default('not-invited'),
  AUTH_ENABLED: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
  AUTH_COOKIE_NAME: z.string().default('vibesuite_session'),
  SESSION_TTL_DAYS: z.coerce.number().int().positive().default(30),
  INVITE_TTL_DAYS: z.coerce.number().int().positive().default(7),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
  AUTH_ALLOW_FIRST_RUN_SETUP: z.enum(['true', 'false']).default('true').transform((v) => v === 'true'),
  /**
   * Comma-separated emails of the people who run the platform (your team). They see workspaces and
   * Settings; everyone else gets the client view. Empty keeps the old behaviour: everyone is staff.
   */
  PLATFORM_STAFF_EMAILS: z.string().default(''),
  TEAM_INVITE_WEBHOOK_URL: z.string().url().optional(),
  // Webhook-issued, one-time account signup links. The secret is required to
  // enable POST /webhooks/signup; leaving it blank keeps the endpoint closed.
  SIGNUP_WEBHOOK_SECRET: z.string().optional(),
  SIGNUP_TTL_HOURS: z.coerce.number().int().min(1).max(720).default(72),
  SIGNUP_DEFAULT_ROLE: z.enum(['viewer', 'member']).default('viewer'),
  // System email via GoHighLevel (team invites and account notices — never calendar invitations).
  // Optional env defaults; anything saved in Team → System email wins over these.
  SYSTEM_EMAIL_GHL_TOKEN: z.string().optional(),
  SYSTEM_EMAIL_GHL_LOCATION_ID: z.string().optional(),
  SYSTEM_EMAIL_FROM: z.string().email().optional(),
  CAMPAIGN_TICK_INTERVAL_MS: z.coerce.number().int().positive().default(300000),
  CAMPAIGN_DEFAULT_DAILY_CAP: z.coerce.number().int().positive().default(800),
  CAMPAIGN_DEFAULT_MIN_DELAY_MS: z.coerce.number().int().min(0).default(5000),
  CAMPAIGN_COOLDOWN_ON_ERRORS: z.coerce.number().int().positive().default(3),
  CAMPAIGN_COOLDOWN_HOURS: z.coerce.number().int().positive().default(24),
  // How long a domain-reputation snapshot stays fresh. Manual "Check now" bypasses it.
  DOMAIN_HEALTH_CACHE_MINUTES: z.coerce.number().int().positive().default(360),
  LOG_LEVEL: z.string().default('info'),
  /**
   * Optional. Error-level log lines are also posted here as `{ text, service, level, time }`
   * (a Slack incoming webhook works as is). Repeats are throttled; see lib/alerts.ts.
   */
  ALERT_WEBHOOK_URL: z.string().url().optional(),
  /**
   * Webhook URLs and a custom AI endpoint may not point at private or internal addresses
   * (see lib/outboundUrl.ts). Set true only for local development or a self-hosted AI gateway
   * on the same private network.
   */
  ALLOW_PRIVATE_OUTBOUND_URLS: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
});

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error('Invalid environment configuration:', JSON.stringify(parsed.error.flatten().fieldErrors, null, 2));
  throw new Error('Invalid environment configuration');
}

/**
 * Fail closed in production.
 *
 * The app previously defaulted to AUTH_ENABLED=false (every request runs as the Default
 * workspace owner) and to plaintext credential storage when no encryption key was set. A single
 * missing env var must not silently expose the whole deployment, so production refuses to start
 * until all three requirements are satisfied.
 */
function productionProblems(config: z.infer<typeof EnvSchema>): string[] {
  if (config.NODE_ENV !== 'production') return [];

  const problems: string[] = [];
  if (!config.AUTH_ENABLED) {
    problems.push('AUTH_ENABLED must be true in production');
  }

  const key = config.CREDENTIALS_ENCRYPTION_KEY?.trim() ?? '';
  if (!key) {
    problems.push('CREDENTIALS_ENCRYPTION_KEY must be set in production');
  } else if (key.length < 32) {
    problems.push('CREDENTIALS_ENCRYPTION_KEY must be at least 32 characters in production');
  }

  if (new URL(config.OAUTH_BASE_URL).protocol !== 'https:') {
    problems.push('OAUTH_BASE_URL must use https:// in production');
  }

  if (new URL(config.GOOGLE_WEBHOOK_URL).protocol !== 'https:') {
    // Google push notifications require a public HTTPS endpoint. Warn rather than block: some
    // deployments may only use the dashboard and not the calendar push path.
    // eslint-disable-next-line no-console
    console.warn(
      '[config] GOOGLE_WEBHOOK_URL is not https:// — Google Calendar push notifications will not work.',
    );
  }

  return problems;
}

/**
 * A development deployment that accidentally reaches a public host should be noisy, not silent.
 * These warnings never fire in tests or production.
 */
function developmentWarnings(config: z.infer<typeof EnvSchema>): void {
  if (config.NODE_ENV !== 'development') return;
  const key = config.CREDENTIALS_ENCRYPTION_KEY?.trim() ?? '';

  if (!config.AUTH_ENABLED) {
    // eslint-disable-next-line no-console
    console.warn(
      '[config] AUTH_ENABLED=false: every request runs as the Default workspace owner. Development only.',
    );
  }
  if (!key) {
    // eslint-disable-next-line no-console
    console.warn(
      '[config] CREDENTIALS_ENCRYPTION_KEY is not set: stored credentials and signup replay tokens are plaintext. Development only.',
    );
  }
  if (new URL(config.OAUTH_BASE_URL).protocol !== 'https:') {
    // eslint-disable-next-line no-console
    console.warn('[config] OAUTH_BASE_URL is not https; use a TLS URL in production.');
  }
}

const problems = productionProblems(parsed.data);
if (problems.length) {
  // eslint-disable-next-line no-console
  console.error(
    ['Refusing to start: unsafe production configuration:', ...problems.map((p) => `  - ${p}`)].join('\n'),
  );
  throw new Error('Unsafe production configuration');
}

developmentWarnings(parsed.data);

export const env = parsed.data;
export type Env = z.infer<typeof EnvSchema>;

