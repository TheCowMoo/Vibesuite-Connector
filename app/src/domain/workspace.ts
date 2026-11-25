export const DEFAULT_WORKSPACE_ID = 'default';

export type WorkspaceRole = 'owner' | 'admin' | 'member' | 'viewer';
export type WorkspaceStatus = 'active' | 'archived' | 'suspended';
export type WorkspacePlanTier = 'trial' | 'starter' | 'growth' | 'agency' | 'custom';

export interface WorkspaceBranding {
  logoUrl?: string;
  accentColor?: string;
  fromName?: string;
}

export interface WorkspaceLimits {
  maxConnections: number;
  maxMembers: number;
  maxActiveCampaigns: number;
  monthlyInvitations: number;
  aiEnabled: boolean;
  deliverabilityEnabled: boolean;
  customBranding: boolean;
}

export interface WorkspacePlan {
  tier: WorkspacePlanTier;
  limits: WorkspaceLimits;
}

export interface WorkspaceRecord {
  id: string;
  name: string;
  slug: string;
  status: WorkspaceStatus;
  branding: WorkspaceBranding;
  plan: WorkspacePlan;
  /** Agency user who controls the commercial plan; not necessarily a current member. */
  billingOwnerId?: string;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
  archivedAt?: number;
}

export interface WorkspaceMemberRecord {
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  status: 'active' | 'disabled';
  invitedBy?: string;
  joinedAt: number;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  slug: string;
  status: WorkspaceStatus;
  branding: WorkspaceBranding;
  plan: WorkspacePlan;
  role: WorkspaceRole;
  billingOwnerId?: string;
}

const PLAN_CATALOG: Record<WorkspacePlanTier, WorkspaceLimits> = {
  trial: {
    maxConnections: 2,
    maxMembers: 3,
    maxActiveCampaigns: 2,
    monthlyInvitations: 500,
    aiEnabled: true,
    deliverabilityEnabled: false,
    customBranding: true,
  },
  starter: {
    maxConnections: 3,
    maxMembers: 5,
    maxActiveCampaigns: 5,
    monthlyInvitations: 5_000,
    aiEnabled: true,
    deliverabilityEnabled: true,
    customBranding: true,
  },
  growth: {
    maxConnections: 10,
    maxMembers: 15,
    maxActiveCampaigns: 20,
    monthlyInvitations: 25_000,
    aiEnabled: true,
    deliverabilityEnabled: true,
    customBranding: true,
  },
  agency: {
    maxConnections: 50,
    maxMembers: 100,
    maxActiveCampaigns: 100,
    monthlyInvitations: 100_000,
    aiEnabled: true,
    deliverabilityEnabled: true,
    customBranding: true,
  },
  custom: {
    maxConnections: 100,
    maxMembers: 250,
    maxActiveCampaigns: 250,
    monthlyInvitations: 500_000,
    aiEnabled: true,
    deliverabilityEnabled: true,
    customBranding: true,
  },
};

export const WORKSPACE_PLAN_TIERS = Object.keys(PLAN_CATALOG) as WorkspacePlanTier[];

export function planFor(tier: WorkspacePlanTier = 'trial'): WorkspacePlan {
  const safe = WORKSPACE_PLAN_TIERS.includes(tier) ? tier : 'trial';
  return { tier: safe, limits: { ...PLAN_CATALOG[safe] } };
}

export function defaultWorkspaceBranding(): WorkspaceBranding {
  return {};
}

export function workspaceSlug(name: string): string {
  const base = String(name || 'workspace')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return base || 'workspace';
}

export function roleAtLeast(role: WorkspaceRole, required: WorkspaceRole): boolean {
  const rank: Record<WorkspaceRole, number> = { viewer: 1, member: 2, admin: 3, owner: 4 };
  return rank[role] >= rank[required];
}

export function publicWorkspace(workspace: WorkspaceRecord, role: WorkspaceRole): WorkspaceSummary {
  return {
    id: workspace.id,
    name: workspace.name,
    slug: workspace.slug,
    status: workspace.status,
    branding: workspace.branding,
    plan: workspace.plan,
    role,
    billingOwnerId: workspace.billingOwnerId,
  };
}
