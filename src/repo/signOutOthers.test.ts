import { beforeEach, describe, expect, it, vi } from 'vitest';

const getUser = vi.fn();
const signOut = vi.fn();
vi.mock('./client.ts', () => ({ supabase: () => ({ auth: { getUser, signOut } }) }));

const { signOutOtherDevices } = await import('./auth.ts');

describe('signing out of all other devices (docs/design/recovery.md)', () => {
  beforeEach(() => {
    getUser.mockReset().mockResolvedValue({ error: null });
    signOut.mockReset().mockResolvedValue({ error: null });
  });

  it('ends the other sessions and never this one', async () => {
    await signOutOtherDevices();
    expect(signOut.mock.calls).toEqual([[{ scope: 'others' }]]);
  });

  it('does not say it is done when this session is no longer good, which the auth client would pass over', async () => {
    getUser.mockResolvedValue({ error: { message: 'Session from session_id claim in JWT does not exist' } });
    await expect(signOutOtherDevices()).rejects.toThrow();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('passes a refusal on', async () => {
    signOut.mockResolvedValue({ error: { message: 'Service unavailable' } });
    await expect(signOutOtherDevices()).rejects.toThrow('Service unavailable');
  });
});
