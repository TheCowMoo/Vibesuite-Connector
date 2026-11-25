import { describe, it, expect, vi, beforeEach } from 'vitest';
import Fastify from 'fastify';

vi.mock('../../src/api/middleware/requireAuth', () => ({
  getAuthUser: vi.fn(() => ({ email: 'admin@example.com' })),
  requireRole: vi.fn(() => async () => {}),
}));
vi.mock('../../src/api/middleware/workspacePlan', () => ({
  requireWorkspaceFeature: vi.fn(async () => ({ id: 'default' })),
}));

vi.mock('../../src/domain/advisor', () => ({
  analyzeAdvisor: vi.fn(),
  applyRecommendation: vi.fn(),
  askAdvisor: vi.fn(),
  dismissRecommendation: vi.fn(),
  getAdvisorState: vi.fn(),
}));

import { advisorRoutes } from '../../src/api/routes/advisor';
import { analyzeAdvisor, getAdvisorState } from '../../src/domain/advisor';
import { clampAdvisorDays } from '../../src/domain/advisorPeriod';

const analyzeMock = analyzeAdvisor as unknown as ReturnType<typeof vi.fn>;
const stateMock = getAdvisorState as unknown as ReturnType<typeof vi.fn>;

describe('advisor routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    analyzeMock.mockResolvedValue({ days: 30, recommendations: [] });
    stateMock.mockResolvedValue({ analysis: null, log: [], appendix: [], aiConfigured: false });
  });

  it('defaults the analysis window to 30 days', async () => {
    const app = Fastify();
    await app.register(advisorRoutes);
    await app.ready();

    const res = await app.inject({ method: 'POST', url: '/api/advisor/analyze', payload: {} });
    expect(res.statusCode).toBe(200);
    expect(analyzeMock).toHaveBeenCalledWith({ days: 30 });
    await app.close();
  });

  it('passes the Statistics period through, clamped to 1–365', async () => {
    const app = Fastify();
    await app.register(advisorRoutes);
    await app.ready();

    await app.inject({ method: 'POST', url: '/api/advisor/analyze', payload: { days: 7 } });
    expect(analyzeMock).toHaveBeenLastCalledWith({ days: 7 });

    await app.inject({ method: 'POST', url: '/api/advisor/analyze', payload: { days: 999 } });
    expect(analyzeMock).toHaveBeenLastCalledWith({ days: 365 });

    await app.inject({ method: 'POST', url: '/api/advisor/analyze', payload: { days: 0 } });
    expect(analyzeMock).toHaveBeenLastCalledWith({ days: 1 });

    await app.inject({ method: 'POST', url: '/api/advisor/analyze', payload: { days: 'later' } });
    expect(analyzeMock).toHaveBeenLastCalledWith({ days: 30 });

    await app.close();
  });

  it('reads the one stored analysis shared with the Assistant tab', async () => {
    const app = Fastify();
    await app.register(advisorRoutes);
    await app.ready();

    const res = await app.inject({ method: 'GET', url: '/api/advisor' });
    expect(res.statusCode).toBe(200);
    expect(stateMock).toHaveBeenCalled();
    await app.close();
  });
});

describe('clampAdvisorDays', () => {
  it('defaults unreadable values and clamps the edges', () => {
    expect(clampAdvisorDays(undefined)).toBe(30);
    expect(clampAdvisorDays(null)).toBe(30);
    expect(clampAdvisorDays('')).toBe(30);
    expect(clampAdvisorDays('nope')).toBe(30);
    expect(clampAdvisorDays(0)).toBe(1);
    expect(clampAdvisorDays(-5)).toBe(1);
    expect(clampAdvisorDays(7.9)).toBe(7);
    expect(clampAdvisorDays(9999)).toBe(365);
  });
});
