import { beforeEach, describe, expect, it, vi } from 'vitest';

const requireSessionActor = vi.fn();
vi.mock('@/lib/security/actor', () => ({ requireSessionActor: () => requireSessionActor() }));
vi.mock('@/lib/supabase/server', () => ({
  createServiceClient: () => {
    throw new Error('service client must not be created before auth');
  },
}));

import { POST as compose } from '../route';
import { POST as classify } from '../../classify/route';

const req = () =>
  new Request('http://localhost/api/x', { method: 'POST', body: '{}' }) as unknown as import('next/server').NextRequest;

beforeEach(() => requireSessionActor.mockReset());

describe.each([
  ['compose', compose],
  ['classify', classify],
])('POST /api/%s auth', (_name, handler) => {
  it('returns 401 without session', async () => {
    requireSessionActor.mockResolvedValue({ ok: false, status: 401, error: 'Authentication required' });
    expect((await handler(req())).status).toBe(401);
  });
  it('returns 403 without professional profile', async () => {
    requireSessionActor.mockResolvedValue({ ok: true, user: { id: 'u1' }, professional: null });
    expect((await handler(req())).status).toBe(403);
  });
});
