import { env } from './env';

export const QUEUE_NAMES = {
  sync: env.SYNC_QUEUE_NAME,
  listSegment: env.LIST_SEGMENT_QUEUE_NAME,
  emailVerify: env.EMAIL_VERIFY_QUEUE_NAME,
} as const;

export const JOB_NAMES = {
  processSync: 'process-sync',
} as const;

export const REDIS_KEYS = {
  connectionsIndex: () => 'connections',
  connection: (id: string) => `conn:${id}:meta`,
  connectionSecrets: (id: string) => `conn:${id}:secrets`,
  oauthState: (state: string) => `oauth:state:${state}`,

  syncToken: (connectionId: string) => `conn:${connectionId}:sync:token`,
  stateHash: (connectionId: string) => `conn:${connectionId}:sync:state`,
  /** Per-event RSVP history: hash email -> JSON[{status, at, initial?}]. */
  rsvpHistory: (connectionId: string, eventId: string) => `conn:${connectionId}:rsvp:history:${eventId}`,
  /** Per-event GoHighLevel delivery log: hash email -> JSON[{at, rsvp, ok, …}]. */
  ghlSyncLog: (connectionId: string, eventId: string) => `conn:${connectionId}:ghl:log:${eventId}`,
  lock: (connectionId: string) => `conn:${connectionId}:lock`,
  /** Set when a change is announced while a sync for this connection is already running. */
  syncPending: (connectionId: string) => `conn:${connectionId}:sync-pending`,
  dispatched: (connectionId: string, fingerprint: string) => `conn:${connectionId}:dispatch:seen:${fingerprint}`,

  watchByChannel: (channelId: string) => `watch:byChannel:${channelId}`,
  watchByConnection: (connectionId: string) => `conn:${connectionId}:watch:channel`,

  mapEvent: (connectionId: string, eventId: string) => `conn:${connectionId}:map:event:${eventId}`,
  mapContact: (connectionId: string, email: string) => `conn:${connectionId}:map:contact:${email.toLowerCase()}`,
  snapshot: (connectionId: string) => `conn:${connectionId}:snapshot`,
  aiSettings: () => 'settings:ai',
  knowledgeIndex: () => 'knowledge:index',
  knowledgeDoc: (id: string) => `knowledge:doc:${id}`,
  listsIndex: () => 'lists:index',
  listsSummary: () => 'lists:summary',
  list: (id: string) => `list:${id}`,
  /** In-flight chunked upload metadata; expires automatically. */
  listUpload: (id: string) => `list:upload:${id}`,
  /** In-flight chunk text, hash index -> chunk. Deleted on complete/abort. */
  listUploadChunks: (id: string) => `list:upload:${id}:chunks`,
  listSegmentStatus: (id: string) => `list:${id}:segment`,
  listSegmentBatches: (id: string, runId: string) => `list:${id}:segment:batches:${runId}`,
  /** Global pre-send email verification cache (email -> GHL result JSON). */
  emailVerifyCache: (email: string) => `email:verify:${email.toLowerCase()}`,
  listVerifyStatus: (id: string) => `list:${id}:verify`,
  listVerifyResults: (id: string) => `list:${id}:verify:results`,
  /** Frozen verification snapshot for a campaign audience. */
  campaignVerifyResults: (id: string) => `campaign:${id}:verification`,
  campaignVerifyAudience: (id: string) => `campaign:${id}:verification:audience`,
  /** Cached observational copy-feature patterns across started campaigns. */
  copyPatterns: () => 'copy:patterns',
  copyWebResearch: (hash: string) => `copy:web-research:${hash}`,
  invitesIndex: () => 'invites:index',
  invite: (id: string) => `invite:${id}`,
  listInvites: (listId: string) => `list:${listId}:invites`,
  listInvited: (listId: string) => `list:${listId}:invited`,
  listInvitedMeta: (listId: string) => `list:${listId}:invitedMeta`,
  inviteSchedulesIndex: () => 'invite:schedules',
  inviteSchedule: (id: string) => `invite:schedule:${id}`,
  videoSettings: () => 'settings:video',
  /** Authorised Zoom hosts, shared by every campaign that picks them. */
  zoomAccountsIndex: () => 'zoom:accounts',
  zoomAccount: (userId: string) => `zoom:account:${userId}`,
  zoomAccountTokens: (userId: string) => `zoom:account:${userId}:tokens`,
  /** After-call setups: named after-call actions with their own Vibesuite API or webhook connection. */
  callSetupsIndex: () => 'callSetups:index',
  callSetup: (id: string) => `callSetup:${id}`,
  callSetupSecrets: (id: string) => `callSetup:${id}:secrets`,
  workspaceCallSetups: (workspaceId: string) => `workspace:${workspaceId}:callSetups`,
  /** Set once the account after-call templates have been turned into setups. */
  callSetupsConverted: () => 'migrations:callSetups:v1',
  sessionsIndex: () => 'sessions:index',
  session: (id: string) => `session:${id}`,
  attendance: (sessionId: string) => `session:${sessionId}:attendance`,
  attendanceDispatched: (sessionId: string, fingerprint: string) => `session:${sessionId}:dispatch:seen:${fingerprint}`,
  /** The workflow already applied to one person in one session (30-day marker). */
  attendanceWorkflowChosen: (sessionId: string, identity: string) => `session:${sessionId}:workflow:${identity}`,
  /** Short lock around one person's workflow application. */
  attendanceWorkflowLock: (sessionId: string, identity: string) => `session:${sessionId}:workflow:lock:${identity}`,
  authUser: (id: string) => `auth:user:${id}`,
  authUsers: () => 'auth:users',
  authEmail: (emailLower: string) => `auth:email:${emailLower}`,
  authInvite: (id: string) => `auth:invite:${id}`,
  authInvites: () => 'auth:invites',
  authSession: (tokenHash: string) => `auth:session:${tokenHash}`,
  authLogins: (userId: string) => `auth:logins:${userId}`,
  authLoginAttempts: (key: string) => `auth:loginAttempts:${key}`,
  authPasswordReset: (tokenHash: string) => `auth:passwordReset:${tokenHash}`,
  authPasswordResetByUser: (userId: string) => `auth:passwordResetByUser:${userId}`,
  authPasswordResetAttempts: (key: string) => `auth:passwordResetAttempts:${key}`,
  // One-time signup links. Only the SHA-256 of the bearer token is stored.
  authSignup: (id: string) => `auth:signup:${id}`,
  authSignups: () => 'auth:signups',
  authSignupToken: (tokenHash: string) => `auth:signupToken:${tokenHash}`,
  authSignupByEmail: (emailLower: string) => `auth:signupByEmail:${emailLower}`,
  authSignupIdempotency: (key: string) => `auth:signupIdempotency:${key}`,
  authSignupAttempts: (key: string) => `auth:signupAttempts:${key}`,
  authAudit: () => 'auth:audit',
  workspace: (id: string) => `workspace:${id}`,
  workspacesIndex: () => 'workspaces:index',
  workspaceMembers: (workspaceId: string) => `workspace:${workspaceId}:members`,
  workspaceMember: (workspaceId: string, userId: string) => `workspace:${workspaceId}:member:${userId}`,
  userWorkspaces: (userId: string) => `workspace:user:${userId}:workspaces`,
  workspaceAudit: (workspaceId: string) => `workspace:${workspaceId}:audit`,
  workspaceUsage: (workspaceId: string, month: string) => `workspace:${workspaceId}:usage:${month}`,
  workspaceConnections: (workspaceId: string) => `workspace:${workspaceId}:connections`,
  workspaceLists: (workspaceId: string) => `workspace:${workspaceId}:lists`,
  workspaceCampaigns: (workspaceId: string) => `workspace:${workspaceId}:campaigns`,
  workspaceSessions: (workspaceId: string) => `workspace:${workspaceId}:sessions`,
  workspaceInvites: (workspaceId: string) => `workspace:${workspaceId}:invites`,
  workspaceInviteSchedules: (workspaceId: string) => `workspace:${workspaceId}:invite:schedules`,
  workspaceSignups: (workspaceId: string) => `workspace:${workspaceId}:signups`,
  workspaceSignupLock: (workspaceId: string) => `workspace:${workspaceId}:signup:lock`,
  workspaceKnowledgeIndex: (workspaceId: string) => `workspace:${workspaceId}:knowledge:index`,
  workspaceKnowledgeDoc: (workspaceId: string, id: string) => `workspace:${workspaceId}:knowledge:doc:${id}`,
  workspaceZoomAccounts: (workspaceId: string) => `workspace:${workspaceId}:zoom:accounts`,
  workspaceZoomAccount: (workspaceId: string, userId: string) => `workspace:${workspaceId}:zoom:account:${userId}`,
  workspaceZoomAccountTokens: (workspaceId: string, userId: string) =>
    `workspace:${workspaceId}:zoom:account:${userId}:tokens`,
  workspaceAiSettings: (workspaceId: string) => `workspace:${workspaceId}:settings:ai`,
  workspaceVideoSettings: (workspaceId: string) => `workspace:${workspaceId}:settings:video`,
  workspaceTeamSettings: (workspaceId: string) => `workspace:${workspaceId}:settings:team`,
  workspaceDigestSettings: (workspaceId: string) => `workspace:${workspaceId}:settings:digest`,
  /** Claimed with SET NX so each weekly results email goes out once, whatever the worker count. */
  workspaceDigestSent: (workspaceId: string, slot: string) => `workspace:${workspaceId}:digest:sent:${slot}`,
  workspaceSystemEmailSettings: (workspaceId: string) => `workspace:${workspaceId}:settings:systemEmail`,
  workspaceAdvisorAnalysis: (workspaceId: string) => `workspace:${workspaceId}:advisor:analysis`,
  workspaceAdvisorApplyLog: (workspaceId: string) => `workspace:${workspaceId}:advisor:applyLog`,
  workspaceCopyPatterns: (workspaceId: string) => `workspace:${workspaceId}:copy:patterns`,
  workspaceDomainHealthIndex: (workspaceId: string) => `workspace:${workspaceId}:domain:health:index`,
  workspaceEmailVerifyCache: (workspaceId: string, email: string) =>
    `workspace:${workspaceId}:email:verify:${email.toLowerCase()}`,
  workspaceListUpload: (workspaceId: string, id: string) => `workspace:${workspaceId}:list:upload:${id}`,
  teamSettings: () => 'settings:team',
  systemEmailSettings: () => 'settings:systemEmail',
  senderProfile: (connectionId: string) => `sender:profile:${connectionId}`,
  senderProfiles: () => 'sender:profiles',
  senderDay: (connectionId: string, date: string) => `sender:day:${connectionId}:${date}`,
  senderHour: (connectionId: string, hour: string) => `sender:hour:${connectionId}:${hour}`,
  senderState: (connectionId: string) => `sender:state:${connectionId}`,
  campaign: (id: string) => `campaign:${id}`,
  campaignsIndex: () => 'campaigns:index',
  campaignRecipients: (id: string) => `campaign:${id}:recipients`,
  campaignVariantMap: (id: string) => `campaign:${id}:variants`,
  campaignTestEvent: (connectionId: string, eventId: string) => `campaign:test-event:${connectionId}:${eventId}`,
  /** Which campaign (and variant) a sent calendar event belongs to, for RSVP webhooks. */
  campaignEvent: (connectionId: string, eventId: string) => `campaign:event:${connectionId}:${eventId}`,
  campaignTestCopyLock: (id: string) => `campaign:${id}:test-copy-lock`,
  campaignCopySuggestionLock: (id: string) => `campaign:${id}:copy-suggestion-lock`,
  campaignQueue: (id: string, connectionId: string) => `campaign:${id}:queue:${connectionId}`,
  campaignSender: (id: string, connectionId: string) => `campaign:${id}:sender:${connectionId}`,
  campaignDispatched: (id: string, email: string) => `campaign:${id}:dispatch:${email.toLowerCase()}`,
  /** Campaign CRM notes/follow-up: hash personKey -> JSON. */
  campaignCrmNotes: (id: string) => `campaign:${id}:crm:notes`,
  /** Cache of DNS-based domain reputation, one key per sending domain. */
  domainHealth: (domain: string) => `domain:health:${domain}`,
  domainHealthIndex: () => 'domain:health:index',
  domainHealthLock: (domain: string) => `domain:health:lock:${domain}`,
  /** The real address behind a `primary` or resource calendar (24-hour TTL). */
  calendarEmail: (connectionId: string) => `conn:${connectionId}:calendarEmail`,
  advisorAnalysis: () => 'advisor:analysis',
  advisorApplyLog: () => 'advisor:applyLog',
} as const;

