import type { FastifyReply, FastifyRequest } from 'fastify';
import { getRequestWorkspace } from './requireAuth';
import { getWorkspace } from '../../domain/workspaceStore';
import { planFor, type WorkspaceRecord } from '../../domain/workspace';
import { env } from '../../config/env';

export type WorkspaceFeature = 'ai' | 'deliverability' | 'customBranding';

const LABELS: Record<WorkspaceFeature, string> = {
  ai: 'AI',
  deliverability: 'Deliverability checks',
  customBranding: 'Custom branding',
};

/**
 * Plan gates are enforced on the server, not just hidden in the UI. Returns the active workspace
 * when the feature is included; otherwise writes the 403 and returns null.
 */
export async function requireWorkspaceFeature(
  req: FastifyRequest,
  reply: FastifyReply,
  feature: WorkspaceFeature,
): Promise<WorkspaceRecord | null> {
  const workspace = await getWorkspace(getRequestWorkspace(req).workspaceId);
  if (!workspace) {
    if (!env.AUTH_ENABLED) {
      return {
        id: 'default',
        name: 'Default workspace',
        slug: 'default',
        status: 'active',
        branding: {},
        plan: planFor('custom'),
        createdBy: 'system',
        createdAt: 0,
        updatedAt: 0,
      };
    }
    reply.code(404).send({ error: 'workspace not found' });
    return null;
  }
  const enabled =
    feature === 'ai'
      ? workspace.plan.limits.aiEnabled
      : feature === 'deliverability'
        ? workspace.plan.limits.deliverabilityEnabled
        : workspace.plan.limits.customBranding;
  if (!enabled) {
    reply.code(403).send({
      error: `${LABELS[feature]} is not included in the ${workspace.plan.tier} plan. Ask your agency to upgrade this workspace.`,
    });
    return null;
  }
  return workspace;
}
